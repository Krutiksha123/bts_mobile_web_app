import type { DataScope, Role } from '@bts/shared';

export interface RequestUser {
  userId: string;
  email: string;
  employeeId: string | null;
  roles: Role[];
  scope: DataScope;
}
