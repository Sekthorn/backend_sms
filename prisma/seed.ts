import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

/**
 * Development seed for local testing.
 *
 * Creates 4 staff records and 4 user accounts (one per role) if they do not
 * already exist. Passwords are bcrypt-hashed. These are DEVELOPMENT credentials
 * only — do not use them in production.
 *
 * Run with: npm run db:seed
 */

const DEV_ACCOUNTS = [
  {
    username: "admin",
    password: "Admin@123",
    roleId: 1, // Super Admin
    staff: {
      employee_id: "EMP-0001",
      first_name: "System",
      last_name: "Administrator",
      gender: "MALE" as const,
      email: "admin@example.com",
      department_id: 1, // IT
      position_id: 3, // System Administrator
    },
  },
  {
    username: "hradmin",
    password: "Hradmin@123",
    roleId: 2, // HR Admin
    staff: {
      employee_id: "EMP-0002",
      first_name: "Hannah",
      last_name: "Richards",
      gender: "FEMALE" as const,
      email: "hradmin@example.com",
      department_id: 2, // HR
      position_id: 5, // HR Manager
    },
  },
  {
    username: "manager",
    password: "Manager@123",
    roleId: 3, // Manager
    staff: {
      employee_id: "EMP-0003",
      first_name: "Michael",
      last_name: "Osei",
      gender: "MALE" as const,
      email: "manager@example.com",
      department_id: 1, // IT
      position_id: 1, // IT Manager
    },
  },
  {
    username: "staff",
    password: "Staff@123",
    roleId: 4, // Staff
    staff: {
      employee_id: "EMP-0004",
      first_name: "Alice",
      last_name: "Mensah",
      gender: "FEMALE" as const,
      email: "staff@example.com",
      department_id: 1, // IT
      position_id: 4, // Software Developer
    },
  },
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Check your .env file.");
  }

  const url = new URL(databaseUrl);
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: url.username,
    password: url.password,
    database: url.pathname.replace(/^\//, ""),
  });
  const prisma = new PrismaClient({ adapter });

  // Create the three staff records without managers first, so the manager
  // (EMP-0003) exists before the staff member (EMP-0004) references it.
  const [adminStaff, hrStaff, managerStaff] = await Promise.all([
    prisma.staff.upsert({
      where: { employee_id: DEV_ACCOUNTS[0].staff.employee_id },
      update: {},
      create: {
        ...DEV_ACCOUNTS[0].staff,
        hire_date: new Date("2024-01-15"),
        employment_type: "FULL_TIME",
        status: "ACTIVE",
      },
    }),
    prisma.staff.upsert({
      where: { employee_id: DEV_ACCOUNTS[1].staff.employee_id },
      update: {},
      create: {
        ...DEV_ACCOUNTS[1].staff,
        hire_date: new Date("2023-06-01"),
        employment_type: "FULL_TIME",
        status: "ACTIVE",
      },
    }),
    prisma.staff.upsert({
      where: { employee_id: DEV_ACCOUNTS[2].staff.employee_id },
      update: {},
      create: {
        ...DEV_ACCOUNTS[2].staff,
        hire_date: new Date("2022-03-10"),
        employment_type: "FULL_TIME",
        status: "ACTIVE",
      },
    }),
  ]);

  const staffMember = await prisma.staff.upsert({
    where: { employee_id: DEV_ACCOUNTS[3].staff.employee_id },
    update: {},
    create: {
      ...DEV_ACCOUNTS[3].staff,
      hire_date: new Date("2024-09-01"),
      employment_type: "FULL_TIME",
      status: "ACTIVE",
      manager_id: managerStaff.id,
    },
  });

  const staffByUsername: Record<string, bigint> = {
    admin: adminStaff.id,
    hradmin: hrStaff.id,
    manager: managerStaff.id,
    staff: staffMember.id,
  };

  for (const account of DEV_ACCOUNTS) {
    const passwordHash = await bcrypt.hash(account.password, 12);

    const user = await prisma.users.upsert({
      where: { username: account.username },
      update: {},
      create: {
        username: account.username,
        email: account.staff.email,
        password_hash: passwordHash,
        status: "ACTIVE",
        role_id: account.roleId,
        staff_id: staffByUsername[account.username],
        password_changed_at: new Date(),
      },
    });

    console.log(`Seeded user: ${account.username} (id=${user.id}, role=${account.roleId})`);
  }

  await prisma.$disconnect();
  console.log("Seed complete.");
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
