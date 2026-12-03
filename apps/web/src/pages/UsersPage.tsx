import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ROLE_LABELS, ROLES, type Role } from '@bts/shared';
import { http } from '../api/client';

interface UserRow {
  id: string;
  email: string;
  isActive: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  roles: Role[];
  employee: { id: string; employeeCode: string; firstName: string; lastName: string } | null;
}

export function UsersPage() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: () => http.get<UserRow[]>('/users') });
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });

  const setRoles = useMutation({ mutationFn: (p: { id: string; roles: Role[] }) => http.patch(`/users/${p.id}/roles`, { roles: p.roles }), onSuccess: refresh });
  const setActive = useMutation({ mutationFn: (p: { id: string; isActive: boolean }) => http.patch(`/users/${p.id}/active`, { isActive: p.isActive }), onSuccess: refresh });
  const reset = useMutation({
    mutationFn: (u: UserRow) => http.post<{ temporaryPassword: string }>(`/users/${u.id}/reset-password`).then((r) => ({ email: u.email, password: r.temporaryPassword })),
    onSuccess: (r) => { setTemp(r); refresh(); },
  });
  const err = setRoles.error || setActive.error || reset.error;

  return (
    <>
      <h1>Users & roles</h1>
      {temp && (
        <div className="card success">
          Temporary password for <strong>{temp.email}</strong>: <code>{temp.password}</code> (shown once; they must change it at sign-in)
          <button className="btn ghost" onClick={() => setTemp(null)}>Dismiss</button>
        </div>
      )}
      {err && <div className="error">{(err as Error).message}</div>}
      <div className="card flush">
        <table>
          <thead><tr><th>User</th><th>Roles</th><th>Last sign-in</th><th>Status</th><th /></tr></thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : 'System account'}</strong><br /><small className="muted">{u.email}</small></td>
                <td>
                  <div className="row wrap tight">
                    {ROLES.map((r) => (
                      <label key={r} className="check small">
                        <input
                          type="checkbox"
                          checked={u.roles.includes(r)}
                          onChange={() => setRoles.mutate({ id: u.id, roles: u.roles.includes(r) ? u.roles.filter((x) => x !== r) : [...u.roles, r] })}
                        />
                        {ROLE_LABELS[r]}
                      </label>
                    ))}
                  </div>
                </td>
                <td>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}</td>
                <td>
                  <span className={`pill ${u.isActive ? 'active' : 'inactive'}`}>{u.isActive ? 'Active' : 'Disabled'}</span>
                  {u.locked && <span className="pill inactive">Locked</span>}
                </td>
                <td className="row tight">
                  <button className="btn ghost small" onClick={() => reset.mutate(u)}>Reset password</button>
                  <button className="btn ghost small" onClick={() => setActive.mutate({ id: u.id, isActive: !u.isActive })}>{u.isActive ? 'Disable' : 'Enable'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
