import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NotificationDto } from '@bts/shared';
import { http } from '../api/client';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () => http.get<{ items: NotificationDto[]; unreadCount: number }>('/notifications'),
    refetchInterval: 60_000,
  });
  const read = useMutation({
    mutationFn: (id: string) => http.post(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const readAll = useMutation({
    mutationFn: () => http.post('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const unread = q.data?.unreadCount ?? 0;
  return (
    <div className="bell" ref={ref}>
      <button className="btn ghost" aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(!open)}>
        Notifications{unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="dropdown-head">
            <strong>Notifications</strong>
            {unread > 0 && <button className="link" onClick={() => readAll.mutate()}>Mark all read</button>}
          </div>
          {!q.data?.items.length && <div className="muted pad">Nothing yet.</div>}
          {q.data?.items.map((n) => (
            <button key={n.id} className={`note ${n.readAt ? '' : 'unread'}`} onClick={() => {
              if (!n.readAt) read.mutate(n.id);
              setOpen(false);
              if (n.link) nav(n.link);
            }}>
              <strong>{n.title}</strong>
              {n.body && <span>{n.body}</span>}
              <small className="muted">{new Date(n.createdAt).toLocaleString()}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
