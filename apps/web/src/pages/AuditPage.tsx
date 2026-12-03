import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { http } from '../api/client';

interface Log { id: string; action: string; entity: string; entityId: string | null; createdAt: string; actor: { email: string } | null; before: unknown; after: unknown }

export function AuditPage() {
  const [entity, setEntity] = useState('');
  const logs = useQuery({ queryKey: ['audit', entity], queryFn: () => http.get<Log[]>(`/audit-logs${entity ? `?entity=${entity}` : ''}`) });
  return (
    <>
      <h1>Audit log</h1>
      <div className="filters">
        <select value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="">All records</option>
          {['employee', 'user', 'department', 'designation', 'setting'].map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
      <div className="card flush">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead>
          <tbody>
            {logs.data?.map((l) => (
              <tr key={l.id}>
                <td>{new Date(l.createdAt).toLocaleString()}</td>
                <td>{l.actor?.email ?? 'system'}</td>
                <td><code>{l.action}</code></td>
                <td><small className="muted">{l.entity} {l.entityId?.slice(0, 8)}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
