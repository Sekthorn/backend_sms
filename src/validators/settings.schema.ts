import { z } from "zod";

const timezoneSchema = z.string().trim().min(1).max(64);
const dateFormatSchema = z.string().trim().min(1).max(20);
const nullableText = (max: number) => z.string().trim().max(max).nullable().optional();

// ---------------------------------------------------------------------------
// Organization settings (PATCH — partial, unknown keys rejected)
// ---------------------------------------------------------------------------

export const organizationSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    code: z.string().trim().min(1).max(50).nullable().optional(),
    email: z.string().trim().email().max(150).nullable().optional(),
    phone: nullableText(50),
    address: nullableText(500),
    website: nullableText(255),
    timezone: timezoneSchema.nullable().optional(),
    dateFormat: dateFormatSchema.nullable().optional(),
    logo: nullableText(500),
  })
  .strict()
  .partial();

// ---------------------------------------------------------------------------
// System preferences (PATCH — partial, unknown keys rejected)
// ---------------------------------------------------------------------------

export const systemSettingsSchema = z
  .object({
    timezone: timezoneSchema,
    dateFormat: dateFormatSchema,
    timeFormat: z.string().trim().min(1).max(20),
    defaultPageSize: z.coerce.number().int().min(1).max(100),
    language: z.string().trim().min(1).max(20),
    theme: z.enum(["light", "dark", "system"]),
  })
  .strict()
  .partial();

// ---------------------------------------------------------------------------
// Security settings (PATCH — partial, unknown keys rejected)
// ---------------------------------------------------------------------------

export const securitySettingsSchema = z
  .object({
    passwordMinLength: z.coerce.number().int().min(6).max(128),
    sessionTimeoutMinutes: z.coerce.number().int().min(5).max(10080),
    maxLoginAttempts: z.coerce.number().int().min(3).max(20),
    lockoutDurationMinutes: z.coerce.number().int().min(1).max(1440),
    lockoutEnabled: z.boolean(),
  })
  .strict()
  .partial();

// ---------------------------------------------------------------------------
// Profile (PATCH — partial, unknown keys rejected; only safe self-service fields)
// ---------------------------------------------------------------------------

export const profileUpdateSchema = z
  .object({
    email: z.string().trim().email().max(150),
    phone: z.string().trim().max(30).nullable(),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
  })
  .strict()
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update" });

// ---------------------------------------------------------------------------
// Password change
// ---------------------------------------------------------------------------

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
  confirmPassword: z.string().min(1).max(200),
});

// ---------------------------------------------------------------------------
// Notification preferences (PATCH — partial, unknown keys rejected)
// ---------------------------------------------------------------------------

export const notificationSettingsSchema = z
  .object({
    emailNotifications: z.boolean(),
    leaveNotifications: z.boolean(),
    attendanceNotifications: z.boolean(),
    securityNotifications: z.boolean(),
    systemNotifications: z.boolean(),
  })
  .strict()
  .partial();

export type OrganizationSettingsInput = z.infer<typeof organizationSettingsSchema>;
export type SystemSettingsInput = z.infer<typeof systemSettingsSchema>;
export type SecuritySettingsInput = z.infer<typeof securitySettingsSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;
