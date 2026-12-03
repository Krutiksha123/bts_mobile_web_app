import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ROLE_LABELS, ROLES, WORK_MODES, hasPermission,
  type CreateEmployeeInput, type DepartmentDto, type DesignationDto, type EmployeeDto, type Paginated, type Role,
} from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

const HR_ASSIGNABLE: Role[] = ['EMPLOYEE', 'TEAM_LEADER', 'HOD'];

const empty: CreateEmployeeInput = {
  firstName: '', lastName: '', workEmail: '', phone: '', dateOfJoining: new Date().toISOString().slice(0, 10),
  workMode: 'OFFICE', departmentId: '', designationId: '', reportingManagerId: '', roles: ['EMPLOYEE'],
};

export function EmployeeFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [form, setForm] = useState<CreateEmployeeInput>(empty);
  const [created, setCreated] = useState<{ employee: EmployeeDto; temporaryPassword: string } | null>(null);

  const existing = useQuery({ queryKey: ['employee', id], queryFn: () => http.get<EmployeeDto>(`/employees/${id}`), enabled: editing });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments') });
  const desgs = useQuery({ queryKey: ['designations'], queryFn: () => http.get<DesignationDto[]>('/designations') });
  const managers = useQuery({
    queryKey: ['employees', 'managers'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200'),
  });

  useEffect(() => {
    const e = existing.data;
    if (!e) return;
    setForm({
      employeeCode: e.employeeCode, firstName: e.firstName, lastName: e.lastName, workEmail: e.workEmail,
      phone: e.phone ?? '', dateOfJoining: e.dateOfJoining, workMode: e.workMode,
      departmentId: e.department?.id ?? '', designationId: e.designation?.id ?? '',
      reportingManagerId: e.reportingManager?.id ?? '', roles: e.roles,
    });
  }, [existing.data]);

  const canAssignAll = hasPermission(user!.roles, 'roles.assign');
  const assignable = canAssignAll ? [...ROLES] : HR_ASSIGNABLE;

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        ...form,
        phone: form.phone || null,
        departmentId: form.departmentId || null,
        designationId: form.designationId || null,
        reportingManagerId: form.reportingManagerId || null,
        employeeCode: form.employeeCode || undefined,
      };
      if (editing) return http.patch<EmployeeDto>(`/employees/${id}`, body);
      return http.post<{ employee: EmployeeDto; temporaryPassword: string }>('/employees', body);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      qc.invalidateQueries({ queryKey: ['employee', id] });
      if (editing) nav(`/employees/${id}`);
      else setCreated(res as { employee: EmployeeDto; temporaryPassword: string });
    },
  });

  const set = <K extends keyof CreateEmployeeInput>(k: K, v: CreateEmployeeInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleRole = (r: Role) =>
    set('roles', form.roles?.includes(r) ? form.roles.filter((x) => x !== r) : [...(form.roles ?? []), r]);

  if (created) {
    return (
      <div className="card narrow">
        <h2>Employee added</h2>
        <p>{created.employee.fullName} ({created.employee.employeeCode}) can now sign in.</p>
        <div className="field"><span>Login email</span><div>{created.employee.workEmail}</div></div>
        <div className="field"><span>Temporary password</span><div><code>{created.temporaryPassword}</code></div></div>
        <p className="muted">Share this password privately. It is shown only once, and they must set a new one at first sign-in.</p>
        <div className="row">
          <Link className="btn" to={`/employees/${created.employee.id}`}>View profile</Link>
          <button className="btn ghost" onClick={() => { setCreated(null); setForm(empty); }}>Add another</button>
        </div>
      </div>
    );
  }

  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  const managerOptions = managers.data?.items.filter((m) => m.id !== id) ?? [];

  return (
    <form className="card" onSubmit={submit}>
      <h2>{editing ? 'Edit employee' : 'Add employee'}</h2>
      <div className="form-grid">
        <label>First name *<input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} required /></label>
        <label>Last name *<input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} required /></label>
        <label>Work email *<input type="email" value={form.workEmail} onChange={(e) => set('workEmail', e.target.value)} required /></label>
        <label>Phone<input value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} placeholder="+91…" /></label>
        <label>Employee code<input value={form.employeeCode ?? ''} onChange={(e) => set('employeeCode', e.target.value.toUpperCase())} placeholder="Auto (BI-####)" /></label>
        <label>Date of joining *<input type="date" value={form.dateOfJoining} onChange={(e) => set('dateOfJoining', e.target.value)} required /></label>
        <label>Department
          <select value={form.departmentId ?? ''} onChange={(e) => set('departmentId', e.target.value)}>
            <option value="">—</option>
            {depts.data?.filter((d) => d.isActive !== false).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label>Designation
          <select value={form.designationId ?? ''} onChange={(e) => set('designationId', e.target.value)}>
            <option value="">—</option>
            {desgs.data?.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
        <label>Reporting manager
          <select value={form.reportingManagerId ?? ''} onChange={(e) => set('reportingManagerId', e.target.value)}>
            <option value="">—</option>
            {managerOptions.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.employeeCode})</option>)}
          </select>
        </label>
        <label>Work mode
          <select value={form.workMode} onChange={(e) => set('workMode', e.target.value as CreateEmployeeInput['workMode'])}>
            {WORK_MODES.map((w) => <option key={w} value={w}>{w[0] + w.slice(1).toLowerCase()}</option>)}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Roles</legend>
        <div className="row wrap">
          {assignable.map((r) => (
            <label key={r} className="check">
              <input type="checkbox" checked={!!form.roles?.includes(r)} disabled={r === 'EMPLOYEE'} onChange={() => toggleRole(r)} />
              {ROLE_LABELS[r]}
            </label>
          ))}
        </div>
        {!canAssignAll && <small className="muted">Director, HR Admin and System Admin roles are assigned by a System Admin.</small>}
      </fieldset>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn ghost" onClick={() => nav(-1)}>Cancel</button>
      </div>
    </form>
  );
}
