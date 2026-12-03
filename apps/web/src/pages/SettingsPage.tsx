import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

type Settings = Record<string, { value: unknown; isDefault: boolean }>;

export function SettingsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => http.get<Settings>('/settings') });
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [parseError, setParseError] = useState('');

  const save = useMutation({
    mutationFn: (p: { key: string; value: unknown }) => http.put(`/settings/${p.key}`, { value: p.value }),
    onSuccess: () => { setEditing(null); qc.invalidateQueries({ queryKey: ['settings'] }); },
  });

  return (
    <>
      <h1>Settings & company policies</h1>
      <p className="muted">
        Values marked <span className="pill pending">assumed</span> are placeholders until HR and the Director confirm the policy.
        {can('settings.manage') ? ' You can edit them here.' : ' A System Admin can change them.'}
      </p>
      <div className="card flush">
        <table>
          <thead><tr><th>Setting</th><th>Value</th><th /></tr></thead>
          <tbody>
            {settings.data && Object.entries(settings.data).map(([key, s]) => (
              <tr key={key}>
                <td><code>{key}</code><br />{s.isDefault ? <span className="pill pending">assumed</span> : <span className="pill active">confirmed</span>}</td>
                <td>
                  {editing === key ? (
                    <>
                      <textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} className="mono" />
                      {(parseError || save.error) && <div className="error">{parseError || (save.error as Error).message}</div>}
                    </>
                  ) : (
                    <pre className="mono">{JSON.stringify(s.value, null, 1)}</pre>
                  )}
                </td>
                <td>
                  {can('settings.manage') && (editing === key ? (
                    <div className="row tight">
                      <button className="btn small" onClick={() => {
                        try { setParseError(''); save.mutate({ key, value: JSON.parse(draft) }); } catch { setParseError('Value is not valid JSON'); }
                      }}>Save</button>
                      <button className="btn ghost small" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="btn ghost small" onClick={() => { setEditing(key); setDraft(JSON.stringify(s.value, null, 2)); setParseError(''); }}>Edit</button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
