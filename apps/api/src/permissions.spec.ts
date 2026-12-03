import { hasPermission, permissionsFor, widestScope } from '@bts/shared';

describe('role rules', () => {
  it('picks the widest scope across roles', () => {
    expect(widestScope(['EMPLOYEE'])).toBe('SELF');
    expect(widestScope(['EMPLOYEE', 'TEAM_LEADER'])).toBe('TEAM');
    expect(widestScope(['TEAM_LEADER', 'HOD'])).toBe('DEPARTMENT');
    expect(widestScope(['EMPLOYEE', 'DIRECTOR'])).toBe('COMPANY');
  });
  it('gives employees self-service only', () => {
    expect(hasPermission(['EMPLOYEE'], 'leave.apply')).toBe(true);
    expect(hasPermission(['EMPLOYEE'], 'leave.approve')).toBe(false);
    expect(hasPermission(['EMPLOYEE'], 'employees.create')).toBe(false);
  });
  it('merges permissions from several roles', () => {
    const p = permissionsFor(['EMPLOYEE', 'HR_ADMIN']);
    expect(p).toContain('employees.create');
    expect(p).toContain('leave.apply');
    expect(new Set(p).size).toBe(p.length);
  });
  it('keeps user management with System Admin', () => {
    expect(hasPermission(['HR_ADMIN'], 'users.manage')).toBe(false);
    expect(hasPermission(['SYSTEM_ADMIN'], 'users.manage')).toBe(true);
  });
});
