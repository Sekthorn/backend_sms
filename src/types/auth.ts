export interface AuthStaff {
  id: bigint;
  employeeId: string;
  firstName: string;
  lastName: string;
}

export interface AuthUser {
  id: bigint;
  username: string;
  email: string;
  status: string;
  roleId: bigint;
  roleName: string;
  staffId: bigint | null;
  staff: AuthStaff | null;
  permissions: string[];
}

export interface SafeUser {
  id: bigint;
  username: string;
  email: string;
  status: string;
  role: { id: bigint; name: string };
  staff: { id: bigint; employeeId: string; firstName: string; lastName: string } | null;
  permissions: string[];
}
