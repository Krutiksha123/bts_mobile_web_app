import type { DataScope, Permission, Role } from './roles';

export const EMPLOYMENT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export const WORK_MODES = ['OFFICE', 'REMOTE', 'HYBRID', 'SITE'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export interface AuthUser {
  id: string;
  email: string;
  employeeId: string | null;
  fullName: string;
  roles: Role[];
  permissions: Permission[];
  scope: DataScope;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface DepartmentDto {
  id: string;
  name: string;
  code: string;
  isActive?: boolean;
  headId: string | null;
  headName?: string | null;
  employeeCount?: number;
}

export interface DesignationDto {
  id: string;
  title: string;
  level: number | null;
}

export interface EmployeeDto {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  workEmail: string;
  phone: string | null;
  dateOfJoining: string;
  status: EmploymentStatus;
  workMode: WorkMode;
  department: { id: string; name: string } | null;
  designation: { id: string; title: string } | null;
  reportingManager: { id: string; fullName: string; employeeCode: string } | null;
  roles: Role[];
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateEmployeeInput {
  employeeCode?: string;
  firstName: string;
  lastName: string;
  workEmail: string;
  phone?: string | null;
  dateOfJoining: string;
  workMode?: WorkMode;
  departmentId?: string | null;
  designationId?: string | null;
  reportingManagerId?: string | null;
  roles?: Role[];
}

export type UpdateEmployeeInput = Partial<CreateEmployeeInput> & { status?: EmploymentStatus };
