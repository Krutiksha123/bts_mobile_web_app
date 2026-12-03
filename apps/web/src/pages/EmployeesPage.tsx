import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { DepartmentDto, EmployeeDto, Paginated } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function EmployeesPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({ page: String(page), pageSize: '25' });
  if (search) params.set('search', search);
  if (departmentId) params.set('departmentId', departmentId);
  if (status) params.set('status', status);

  const { data, isLoading, error } = useQuery({
    queryKey: ['employees', params.toString()],
    queryFn: () => http.get<Paginated<EmployeeDto>>(`/employees?${params}`),
  });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments') });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <div className="page-head">
        <h1>Employees</h1>
        {can('employees.create') && <Link className="btn" to="/employees/new">Add employee</Link>}
      </div>
      <div className="filters">
        <input placeholder="Search name, email or code" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setPage(1); }}>
          <option value="">All departments</option>
          {depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>
      <div className="card flush">
        {error && <div className="error pad">{(error as Error).message}</div>}
        <table className="clickable">
          <thead>
            <tr><th>Code</th><th>Name</th><th>Department</th><th>Designation</th><th>Reports to</th><th>Status</th></tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {data?.items.length === 0 && <tr><td colSpan={6} className="muted">No employees match these filters.</td></tr>}
            {data?.items.map((e) => (
              <tr key={e.id} onClick={() => nav(`/employees/${e.id}`)}>
                <td>{e.employeeCode}</td>
                <td><strong>{e.fullName}</strong><br /><small className="muted">{e.workEmail}</small></td>
                <td>{e.department?.name ?? '—'}</td>
                <td>{e.designation?.title ?? '—'}</td>
                <td>{e.reportingManager?.fullName ?? '—'}</td>
                <td><span className={`pill ${e.status.toLowerCase()}`}>{e.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && data.total > data.pageSize && (
        <div className="pager">
          <button className="btn ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages} · {data.total} employees</span>
          <button className="btn ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
