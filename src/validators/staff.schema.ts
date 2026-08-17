import { z } from "zod";

const emergencyContactSchema = z.object({
  name: z.string().trim().min(1, "Contact name is required").max(150),
  relationship: z.string().trim().min(1, "Relationship is required").max(50),
  phone: z.string().trim().min(1, "Contact phone is required").max(30),
  email: z.string().trim().email("Invalid contact email").max(150).nullable().optional(),
  address: z.string().trim().max(1000).nullable().optional(),
  isPrimary: z.boolean().optional(),
});

export const createStaffSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee ID is required").max(30, "Employee ID is too long"),
  firstName: z.string().trim().min(1, "First name is required").max(100, "First name is too long"),
  lastName: z.string().trim().min(1, "Last name is required").max(100, "Last name is too long"),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).nullable().optional(),
  dateOfBirth: z.coerce.date().nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email("Invalid email address").max(150).nullable().optional(),
  address: z.string().trim().max(1000).nullable().optional(),
  departmentId: z.coerce.number().int().positive("Department is required"),
  positionId: z.coerce.number().int().positive("Position is required"),
  hireDate: z.coerce.date(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"]).optional(),
  managerId: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(["ACTIVE", "ON_LEAVE", "INACTIVE"]).optional(),
  emergencyContacts: z.array(emergencyContactSchema).max(10).optional(),
});

export const updateStaffSchema = createStaffSchema.omit({ emergencyContacts: true }).partial();

export const staffListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  positionId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "ON_LEAVE", "INACTIVE"]).optional(),
  hireDateFrom: z.coerce.date().optional(),
  hireDateTo: z.coerce.date().optional(),
  sortBy: z
    .enum(["employeeId", "firstName", "lastName", "hireDate", "createdAt", "status"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type StaffListQuery = z.infer<typeof staffListQuerySchema>;
