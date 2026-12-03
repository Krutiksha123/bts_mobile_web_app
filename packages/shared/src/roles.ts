/**
 * Roles and permissions for BuildINT One (scope doc section 3 and 13).
 * This file is shared by the API, web portal and mobile app so that every
 * layer checks access with the same rules.
 */

export const ROLES = [
  'SYSTEM_ADMIN',
  'DIRECTOR',
  'HR_ADMIN',
  'HOD',
  'TEAM_LEADER',
  'EMPLOYEE',
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  SYSTEM_ADMIN: 'System Admin',
  DIRECTOR: 'Director',
  HR_ADMIN: 'HR Admin',
  HOD: 'Head of Department',
  TEAM_LEADER: 'Team Leader',
  EMPLOYEE: 'Employee',
};

/**
 * How much of the organisation a role may see.
 * - SELF: only the user's own records
 * - TEAM: the user plus everyone who reports to them (directly or indirectly)
 * - DEPARTMENT: everyone in the departments the user heads, plus TEAM
 * - COMPANY: everyone
 */
export const DATA_SCOPES = ['SELF', 'TEAM', 'DEPARTMENT', 'COMPANY'] as const;
export type DataScope = (typeof DATA_SCOPES)[number];

const SCOPE_RANK: Record<DataScope, number> = { SELF: 0, TEAM: 1, DEPARTMENT: 2, COMPANY: 3 };

export const ROLE_SCOPE: Record<Role, DataScope> = {
  SYSTEM_ADMIN: 'COMPANY',
  DIRECTOR: 'COMPANY',
  HR_ADMIN: 'COMPANY',
  HOD: 'DEPARTMENT',
  TEAM_LEADER: 'TEAM',
  EMPLOYEE: 'SELF',
};

/** The widest scope across all roles a user holds. */
export function widestScope(roles: readonly Role[]): DataScope {
  let best: DataScope = 'SELF';
  for (const r of roles) {
    const s = ROLE_SCOPE[r];
    if (SCOPE_RANK[s] > SCOPE_RANK[best]) best = s;
  }
  return best;
}

export const PERMISSIONS = [
  // Users & access
  'users.manage',
  'roles.assign',
  'settings.manage',
  // Organisation
  'org.read',
  'org.manage',
  // Employees
  'employees.read',
  'employees.create',
  'employees.update',
  'employees.deactivate',
  'employees.documents',
  // Later modules (declared now so the matrix is complete)
  'attendance.mark',
  'attendance.review',
  'attendance.manage',
  'leave.apply',
  'leave.approve',
  'leave.manage',
  'tasks.read',
  'tasks.assign',
  'tasks.update',
  'projects.read',
  'projects.manage',
  'kpi.read',
  'kpi.manage',
  'performance.review',
  'achievements.create',
  'achievements.review',
  'onboarding.manage',
  'reports.view',
  'reports.export',
  'reports.schedule',
  'audit.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const EMPLOYEE_BASE: Permission[] = [
  'org.read',
  'employees.read',
  'attendance.mark',
  'leave.apply',
  'tasks.read',
  'tasks.update',
  'projects.read',
  'kpi.read',
  'achievements.create',
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  EMPLOYEE: EMPLOYEE_BASE,
  TEAM_LEADER: [
    ...EMPLOYEE_BASE,
    'attendance.review',
    'leave.approve',
    'tasks.assign',
    'kpi.manage',
    'performance.review',
    'achievements.review',
    'reports.view',
  ],
  HOD: [
    ...EMPLOYEE_BASE,
    'attendance.review',
    'leave.approve',
    'tasks.assign',
    'projects.manage',
    'kpi.manage',
    'performance.review',
    'achievements.review',
    'reports.view',
    'reports.export',
  ],
  HR_ADMIN: [
    ...EMPLOYEE_BASE,
    'org.manage',
    'employees.create',
    'employees.update',
    'employees.deactivate',
    'employees.documents',
    'attendance.review',
    'attendance.manage',
    'leave.approve',
    'leave.manage',
    'kpi.manage',
    'onboarding.manage',
    'achievements.review',
    'reports.view',
    'reports.export',
    'audit.read',
  ],
  DIRECTOR: [
    ...EMPLOYEE_BASE,
    'leave.approve',
    'tasks.assign',
    'projects.manage',
    'performance.review',
    'achievements.review',
    'reports.view',
    'reports.export',
    'reports.schedule',
    'audit.read',
  ],
  SYSTEM_ADMIN: [
    ...EMPLOYEE_BASE,
    'users.manage',
    'roles.assign',
    'settings.manage',
    'org.manage',
    'employees.create',
    'employees.update',
    'employees.deactivate',
    'reports.schedule',
    'audit.read',
  ],
};

export function permissionsFor(roles: readonly Role[]): Permission[] {
  const set = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r]) set.add(p);
  return [...set];
}

export function hasPermission(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(permission));
}
