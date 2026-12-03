import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { DepartmentDto, DesignationDto, EmployeeDto, Paginated } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function OrgPage() {
  const { can } = useAuth();
  const manage = can('org.manage');
  const qc = useQueryClient();
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments') });
  const desgs = useQuery({ queryKey: ['designations'], queryFn: () => http.get<DesignationDto[]>('/designations') });
  const emps = useQuery({
    queryKey: ['employees', 'managers'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200'),
    enabled: manage,
  });

  const [dName, setDName] = useState('');
  const [dCode, setDCode] = useState('');
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState('');

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['departments'] });
    qc.invalidateQueries({ queryKey: ['designations'] });
  };
  const addDept = useMutation({ mutationFn: () => http.post('/departments', { name: dName, code: dCode }), onSuccess: () => { setDName(''); setDCode(''); refresh(); } });
  const setHead = useMutation({ mutationFn: (p: { id: string; headId: string | null }) => http.patch(`/departments/${p.id}`, { headId: p.headId }), onSuccess: refresh });
  const addDesg = useMutation({ mutationFn: () => http.post('/designations', { title, level: level ? Number(level) : null }), onSuccess: () => { setTitle(''); setLevel(''); refresh(); } });

  return (
    <>
      <h1>Departments & designations</h1>
      <div className="grid2">
        <div className="card">
          <h3>Departments</h3>
          <table>
            <thead><tr><th>Name</th><th>Code</th><th>Head (HOD)</th><th className="num">Active</th></tr></thead>
            <tbody>
              {depts.data?.map((d) => (
                <tr key={d.id}>
                  <td>{d.name}</td>
                  <td>{d.code}</td>
                  <td>
                    {manage ? (
                      <select value={d.headId ?? ''} onChange={(e) => setHead.mutate({ id: d.id, headId: e.target.value || null })}>
                        <option value="">—</option>
                        {emps.data?.items.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
                      </select>
                    ) : d.headName ?? '—'}
                  </td>
                  <td className="num">{d.employeeCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {manage && (
            <form className="row inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); addDept.mutate(); }}>
              <input placeholder="New department" value={dName} onChange={(e) => setDName(e.target.value)} required />
              <input placeholder="Code" value={dCode} onChange={(e) => setDCode(e.target.value.toUpperCase())} required style={{ width: 90 }} />
              <button className="btn">Add</button>
            </form>
          )}
          {(addDept.error || setHead.error) && <div className="error">{((addDept.error || setHead.error) as Error).message}</div>}
          <small className="muted">The department head sees everyone in that department.</small>
        </div>
        <div className="card">
          <h3>Designations</h3>
          <table>
            <thead><tr><th>Title</th><th className="num">Level</th></tr></thead>
            <tbody>{desgs.data?.map((d) => <tr key={d.id}><td>{d.title}</td><td className="num">{d.level ?? '—'}</td></tr>)}</tbody>
          </table>
          {manage && (
            <form className="row inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); addDesg.mutate(); }}>
              <input placeholder="New designation" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <input placeholder="Level" type="number" min={1} max={20} value={level} onChange={(e) => setLevel(e.target.value)} style={{ width: 80 }} />
              <button className="btn">Add</button>
            </form>
          )}
          {addDesg.error && <div className="error">{(addDesg.error as Error).message}</div>}
        </div>
      </div>
    </>
  );
}
