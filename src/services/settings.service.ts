import bcrypt from "bcryptjs";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { AppError, errors } from "@/lib/errors";
import type { AuthUser } from "@/types/auth";
import type {
  ChangePasswordInput,
  NotificationSettingsInput,
  OrganizationSettingsInput,
  ProfileUpdateInput,
  SecuritySettingsInput,
  SystemSettingsInput,
} from "@/validators/settings.schema";

// ---------------------------------------------------------------------------
// Storage keys
//
// Server-level settings are persisted in the existing `system_settings`
// key/value table, namespaced by prefix so the structured endpoints never
// collide with each other or with arbitrary legacy keys. Per-user notification
// preferences use a `user.<id>.notify.*` namespace (the table has no user_id
// column, so the owner is encoded in the key and enforced in the service).
// ---------------------------------------------------------------------------

const LEGACY_ORG_NAME_KEY = "company_name";

const ORG_KEYS: Record<string, string> = {
  name: "org.name",
  code: "org.code",
  email: "org.email",
  phone: "org.phone",
  address: "org.address",
  website: "org.website",
  timezone: "org.timezone",
  dateFormat: "org.date_format",
  logo: "org.logo",
};

const SYS_KEYS: Record<string, string> = {
  timezone: "sys.timezone",
  dateFormat: "sys.date_format",
  timeFormat: "sys.time_format",
  defaultPageSize: "sys.default_page_size",
  language: "sys.language",
  theme: "sys.theme",
};

const SEC_KEYS: Record<string, string> = {
  passwordMinLength: "sec.password_min_length",
  sessionTimeoutMinutes: "sec.session_timeout",
  maxLoginAttempts: "sec.max_login_attempts",
  lockoutDurationMinutes: "sec.lockout_duration",
  lockoutEnabled: "sec.lockout_enabled",
};

const NOTIFY_FIELDS: Record<string, string> = {
  emailNotifications: "email",
  leaveNotifications: "leave",
  attendanceNotifications: "attendance",
  securityNotifications: "security",
  systemNotifications: "system",
};

const DEFAULTS = {
  system: {
    timezone: "Asia/Phnom_Penh",
    dateFormat: "YYYY-MM-DD",
    timeFormat: "HH:mm",
    defaultPageSize: 20,
    language: "en",
    theme: "light",
  },
  security: {
    passwordMinLength: 8,
    sessionTimeoutMinutes: 480,
    maxLoginAttempts: 5,
    lockoutDurationMinutes: 30,
    lockoutEnabled: true,
  },
  notifications: {
    email: true,
    leave: true,
    attendance: true,
    security: true,
    system: true,
  },
} as const;

function notifyKey(userId: bigint, field: string): string {
  return `user.${userId.toString()}.notify.${field}`;
}

// ---------------------------------------------------------------------------
// Low-level settings read/write + coercion
// ---------------------------------------------------------------------------

async function readSettings(keys: string[]): Promise<Map<string, string | null>> {
  if (!keys.length) return new Map();
  const rows = await prisma.system_settings.findMany({
    where: { setting_key: { in: keys } },
  });
  return new Map(rows.map((r) => [r.setting_key, r.setting_value]));
}

async function upsertSettings(
  entries: { key: string; value: string | null }[],
  userId: bigint,
): Promise<void> {
  if (!entries.length) return;
  await prisma.$transaction(
    entries.map((e) =>
      prisma.system_settings.upsert({
        where: { setting_key: e.key },
        update: { setting_value: e.value, updated_by: userId },
        create: { setting_key: e.key, setting_value: e.value, updated_by: userId },
      }),
    ),
  );
}

function toEntries(input: Record<string, unknown>, keyMap: Record<string, string>) {
  const entries: { key: string; value: string | null }[] = [];
  for (const [field, key] of Object.entries(keyMap)) {
    if (input[field] !== undefined) {
      const v = input[field];
      entries.push({ key, value: v == null ? null : String(v) });
    }
  }
  return entries;
}

function str(map: Map<string, string | null>, key: string): string | null {
  return map.get(key) ?? null;
}

function bool(map: Map<string, string | null>, key: string, def: boolean): boolean {
  const v = map.get(key);
  if (v == null) return def;
  return v === "true" || v === "1";
}

function int(map: Map<string, string | null>, key: string, def: number): number {
  const v = map.get(key);
  if (v == null || v === "") return def;
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? def : n;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format();
    return true;
  } catch {
    return false;
  }
}

function assertTimezone(tz: string | null | undefined): void {
  if (tz && !isValidTimezone(tz)) {
    throw new AppError(422, "INVALID_TIMEZONE", `Invalid timezone: ${tz}`);
  }
}

export function assertPasswordPolicy(password: string, minLength: number): void {
  const missing: string[] = [];
  if (password.length < minLength) missing.push(`at least ${minLength} characters`);
  if (!/[A-Z]/.test(password)) missing.push("an uppercase letter");
  if (!/[a-z]/.test(password)) missing.push("a lowercase letter");
  if (!/[0-9]/.test(password)) missing.push("a number");
  if (!/[^A-Za-z0-9]/.test(password)) missing.push("a special character");
  if (missing.length) {
    throw new AppError(422, "PASSWORD_POLICY_FAILED", `Password must contain ${missing.join(", ")}`);
  }
}

export async function getPasswordMinLength(): Promise<number> {
  const map = await readSettings([SEC_KEYS.passwordMinLength]);
  return int(map, SEC_KEYS.passwordMinLength, DEFAULTS.security.passwordMinLength);
}

// ---------------------------------------------------------------------------
// Organization settings
// ---------------------------------------------------------------------------

export async function getOrganizationSettings() {
  const map = await readSettings([...Object.values(ORG_KEYS), LEGACY_ORG_NAME_KEY]);
  return {
    name: str(map, ORG_KEYS.name) ?? str(map, LEGACY_ORG_NAME_KEY),
    code: str(map, ORG_KEYS.code),
    email: str(map, ORG_KEYS.email),
    phone: str(map, ORG_KEYS.phone),
    address: str(map, ORG_KEYS.address),
    website: str(map, ORG_KEYS.website),
    timezone: str(map, ORG_KEYS.timezone),
    dateFormat: str(map, ORG_KEYS.dateFormat),
    logo: str(map, ORG_KEYS.logo),
  };
}

export async function updateOrganizationSettings(
  input: OrganizationSettingsInput,
  user: AuthUser,
  request: NextRequest,
) {
  assertTimezone(input.timezone);

  await upsertSettings(toEntries(input, ORG_KEYS), user.id);

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "SETTINGS",
    targetType: "settings",
    targetId: "organization",
    result: "SUCCESS",
    metadata: { fields: Object.keys(input) },
    request,
  });

  return getOrganizationSettings();
}

// ---------------------------------------------------------------------------
// System preferences
// ---------------------------------------------------------------------------

export async function getSystemSettings() {
  const map = await readSettings(Object.values(SYS_KEYS));
  return {
    timezone: str(map, SYS_KEYS.timezone) ?? DEFAULTS.system.timezone,
    dateFormat: str(map, SYS_KEYS.dateFormat) ?? DEFAULTS.system.dateFormat,
    timeFormat: str(map, SYS_KEYS.timeFormat) ?? DEFAULTS.system.timeFormat,
    defaultPageSize: int(map, SYS_KEYS.defaultPageSize, DEFAULTS.system.defaultPageSize),
    language: str(map, SYS_KEYS.language) ?? DEFAULTS.system.language,
    theme: str(map, SYS_KEYS.theme) ?? DEFAULTS.system.theme,
  };
}

export async function updateSystemSettings(
  input: SystemSettingsInput,
  user: AuthUser,
  request: NextRequest,
) {
  assertTimezone(input.timezone);

  await upsertSettings(toEntries(input, SYS_KEYS), user.id);

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "SETTINGS",
    targetType: "settings",
    targetId: "system",
    result: "SUCCESS",
    metadata: { fields: Object.keys(input) },
    request,
  });

  return getSystemSettings();
}

// ---------------------------------------------------------------------------
// Security settings
// ---------------------------------------------------------------------------

export async function getSecuritySettings() {
  const map = await readSettings(Object.values(SEC_KEYS));
  return {
    passwordMinLength: int(map, SEC_KEYS.passwordMinLength, DEFAULTS.security.passwordMinLength),
    sessionTimeoutMinutes: int(
      map,
      SEC_KEYS.sessionTimeoutMinutes,
      DEFAULTS.security.sessionTimeoutMinutes,
    ),
    maxLoginAttempts: int(map, SEC_KEYS.maxLoginAttempts, DEFAULTS.security.maxLoginAttempts),
    lockoutDurationMinutes: int(
      map,
      SEC_KEYS.lockoutDurationMinutes,
      DEFAULTS.security.lockoutDurationMinutes,
    ),
    lockoutEnabled: bool(map, SEC_KEYS.lockoutEnabled, DEFAULTS.security.lockoutEnabled),
    // MFA is not implemented; reported explicitly rather than as a fake toggle.
    mfa: { supported: false, enabled: false },
  };
}

export async function updateSecuritySettings(
  input: SecuritySettingsInput,
  user: AuthUser,
  request: NextRequest,
) {
  await upsertSettings(toEntries(input, SEC_KEYS), user.id);

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "SETTINGS",
    targetType: "settings",
    targetId: "security",
    result: "SUCCESS",
    metadata: { fields: Object.keys(input) },
    request,
  });

  return getSecuritySettings();
}

// ---------------------------------------------------------------------------
// User profile
// ---------------------------------------------------------------------------

export async function getProfile(user: AuthUser) {
  const row = await prisma.users.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      username: true,
      email: true,
      status: true,
      last_login_at: true,
      password_changed_at: true,
      created_at: true,
      roles: { select: { id: true, name: true } },
      staff: {
        select: {
          id: true,
          employee_id: true,
          first_name: true,
          last_name: true,
          phone: true,
          email: true,
          departments_staff_department_idTodepartments: { select: { name: true } },
          positions: { select: { title: true } },
        },
      },
    },
  });
  if (!row) throw errors.notFound("User not found");

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    status: row.status,
    name: row.staff ? `${row.staff.first_name} ${row.staff.last_name}`.trim() : null,
    role: { id: row.roles.id, name: row.roles.name },
    staff: row.staff
      ? {
          id: row.staff.id,
          employeeId: row.staff.employee_id,
          firstName: row.staff.first_name,
          lastName: row.staff.last_name,
          phone: row.staff.phone,
          email: row.staff.email,
          department: row.staff.departments_staff_department_idTodepartments.name,
          position: row.staff.positions.title,
        }
      : null,
    lastLoginAt: row.last_login_at,
    passwordChangedAt: row.password_changed_at,
    createdAt: row.created_at,
  };
}

export async function updateProfile(
  user: AuthUser,
  input: ProfileUpdateInput,
  request: NextRequest,
) {
  // Email (login email) uniqueness, excluding self.
  if (input.email !== undefined && input.email.toLowerCase() !== user.email.toLowerCase()) {
    const existing = await prisma.users.findUnique({ where: { email: input.email } });
    if (existing) throw new AppError(409, "DUPLICATE_EMAIL", "Email already exists");
  }

  const needsStaff =
    input.firstName !== undefined || input.lastName !== undefined || input.phone !== undefined;
  if (needsStaff && !user.staffId) {
    throw new AppError(
      422,
      "PROFILE_NOT_FOUND",
      "No staff record is linked to your account to update name or phone",
    );
  }

  if (input.email !== undefined) {
    await prisma.users.update({ where: { id: user.id }, data: { email: input.email } });
  }

  if (needsStaff && user.staffId) {
    await prisma.staff.update({
      where: { id: user.staffId },
      data: {
        ...(input.firstName !== undefined ? { first_name: input.firstName } : {}),
        ...(input.lastName !== undefined ? { last_name: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });
  }

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "PROFILE",
    targetType: "user",
    targetId: user.id.toString(),
    result: "SUCCESS",
    metadata: { fields: Object.keys(input) },
    request,
  });

  return getProfile(user);
}

// ---------------------------------------------------------------------------
// Password change
// ---------------------------------------------------------------------------

export async function changePassword(
  user: AuthUser,
  input: ChangePasswordInput,
  request: NextRequest,
) {
  const existing = await prisma.users.findUnique({
    where: { id: user.id },
    select: { password_hash: true },
  });
  if (!existing) throw errors.notFound("User not found");

  const currentValid = await bcrypt.compare(input.currentPassword, existing.password_hash);
  if (!currentValid) {
    await writeAuditLog({
      userId: user.id,
      action: "PASSWORD_CHANGED",
      module: "AUTH",
      targetType: "user",
      targetId: user.id.toString(),
      result: "FAILURE",
      metadata: { reason: "invalid_current_password" },
      request,
    });
    throw new AppError(401, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
  }

  if (input.confirmPassword !== input.newPassword) {
    throw new AppError(422, "PASSWORD_CONFIRMATION_MISMATCH", "New password and confirmation do not match");
  }

  const sameAsCurrent = await bcrypt.compare(input.newPassword, existing.password_hash);
  if (sameAsCurrent) {
    throw new AppError(422, "PASSWORD_POLICY_FAILED", "New password must differ from the current password");
  }

  const minLength = await getPasswordMinLength();
  assertPasswordPolicy(input.newPassword, minLength);

  const hash = await bcrypt.hash(input.newPassword, 12);
  await prisma.users.update({
    where: { id: user.id },
    data: { password_hash: hash, password_changed_at: new Date() },
  });

  await writeAuditLog({
    userId: user.id,
    action: "PASSWORD_CHANGED",
    module: "AUTH",
    targetType: "user",
    targetId: user.id.toString(),
    result: "SUCCESS",
    request,
  });

  return { message: "Password changed successfully" };
}

// ---------------------------------------------------------------------------
// Notification preferences (per user)
// ---------------------------------------------------------------------------

export async function getNotificationSettings(user: AuthUser) {
  const keys = Object.values(NOTIFY_FIELDS).map((f) => notifyKey(user.id, f));
  const map = await readSettings(keys);

  return {
    emailNotifications: bool(map, notifyKey(user.id, "email"), DEFAULTS.notifications.email),
    leaveNotifications: bool(map, notifyKey(user.id, "leave"), DEFAULTS.notifications.leave),
    attendanceNotifications: bool(
      map,
      notifyKey(user.id, "attendance"),
      DEFAULTS.notifications.attendance,
    ),
    securityNotifications: bool(
      map,
      notifyKey(user.id, "security"),
      DEFAULTS.notifications.security,
    ),
    systemNotifications: bool(map, notifyKey(user.id, "system"), DEFAULTS.notifications.system),
  };
}

export async function updateNotificationSettings(
  user: AuthUser,
  input: NotificationSettingsInput,
  request: NextRequest,
) {
  const entries: { key: string; value: string | null }[] = [];
  for (const [field, suffix] of Object.entries(NOTIFY_FIELDS) as [
    keyof NotificationSettingsInput,
    string,
  ][]) {
    if (input[field] !== undefined) {
      entries.push({ key: notifyKey(user.id, suffix), value: String(input[field]) });
    }
  }

  await upsertSettings(entries, user.id);

  await writeAuditLog({
    userId: user.id,
    action: "UPDATE",
    module: "SETTINGS",
    targetType: "notification_preferences",
    targetId: user.id.toString(),
    result: "SUCCESS",
    request,
  });

  return getNotificationSettings(user);
}
