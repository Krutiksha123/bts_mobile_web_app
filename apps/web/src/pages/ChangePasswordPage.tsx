import { useState, type FormEvent } from 'react';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function ChangePasswordPage({ forced = false }: { forced?: boolean }) {
  const { logout, login, user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return setMsg({ ok: false, text: 'New passwords do not match' });
    try {
      await http.post('/auth/change-password', { currentPassword: current, newPassword: next });
      // Changing the password signs out every session, so sign in again with the new one.
      await login(user!.email, next);
      setMsg({ ok: true, text: 'Password changed' });
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  };

  const form = (
    <form className="card narrow" onSubmit={submit}>
      <h2>{forced ? 'Set a new password' : 'Change password'}</h2>
      {forced && <p className="muted">You signed in with a temporary password. Please choose your own to continue.</p>}
      <label>Current password<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
      <label>New password<input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></label>
      <small className="muted">At least 8 characters with upper case, lower case and a digit.</small>
      <label>Confirm new password<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></label>
      {msg && <div className={msg.ok ? 'success' : 'error'}>{msg.text}</div>}
      <div className="row">
        <button className="btn">Save password</button>
        {forced && <button type="button" className="btn ghost" onClick={logout}>Log out</button>}
      </div>
    </form>
  );
  return forced ? <div className="login-wrap">{form}</div> : form;
}
