import { PrismaClient } from "@/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

/**
 * Reusable PrismaClient instance for Next.js.
 *
 * In development, Next.js hot-reloads modules, which would otherwise create a
 * new PrismaClient (and a new database connection pool) on every change. We
 * cache the instance on `globalThis` so a single client is reused for the
 * lifetime of the process.
 */

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Check your .env file.");
  }

  // Prisma 7 requires a driver adapter. The MariaDB connector speaks the MySQL
  // protocol, so it is the adapter of choice for a MySQL database. The adapter
  // does not accept the "mysql://" scheme, so we parse the URL and pass a
  // config object instead.
  const url = new URL(databaseUrl);

  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: url.username,
    password: url.password,
    database: url.pathname.replace(/^\//, ""),
  });

  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
