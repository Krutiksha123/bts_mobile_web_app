import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { CorrectionDto, LeaveBalanceDto, LeaveRequestDto, NotificationDto, TaskDto, TodayAttendance } from '@bts/shared';
import { TodayCard } from '../../components/TodayCard';
import { Card, s } from '../../components/ui';
import { TaskRow } from '../../components/work';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';

const QUICK = [
  { label: 'Check in', to: '/attendance' },
  { label: 'Apply leave', to: '/leave' },
  { label: 'Daily update', to: '/tasks' },
  { label: 'My profile', to: '/profile' },
] as const;

export default function Home() {
  const { user } = useAuth();
  const today = useApi<TodayAttendance>('/attendance/today');
  const balances = useApi<LeaveBalanceDto[]>('/leave/balances/me');
  const notes = useApi<{ items: NotificationDto[]; unreadCount: number }>('/notifications');
  const p = user?.permissions ?? [];
  const canLeave = p.includes('leave.approve') || p.includes('leave.manage');
  const canAtt = p.includes('attendance.review') || p.includes('attendance.manage');
  const pendingLeave = useApi<LeaveRequestDto[]>(canLeave ? '/leave/requests?view=approvals&status=PENDING' : null);
  const pendingCorr = useApi<CorrectionDto[]>(canAtt ? '/attendance/corrections?view=review&status=PENDING' : null);
  const tasks = useApi<TaskDto[]>('/tasks?view=mine&status=open');
  const waiting = (pendingLeave.data?.length ?? 0) + (pendingCorr.data?.length ?? 0);
  const reload = () => { today.reload(); balances.reload(); notes.reload(); pendingLeave.reload(); pendingCorr.reload(); tasks.reload(); };
  // Refresh when returning to Home from another tab.
  useFocusEffect(useCallback(() => {
    today.reload(); balances.reload(); notes.reload(); pendingLeave.reload(); pendingCorr.reload(); tasks.reload();
  }, [today.reload, balances.reload, notes.reload, pendingLeave.reload, pendingCorr.reload, tasks.reload]));
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={today.loading} onRefresh={reload} />}>
      <Text style={s.h1}>{greet}, {user!.fullName.split(' ')[0]}</Text>
      <TodayCard today={today.data} onChange={today.reload} />
      {waiting > 0 && (
        <Pressable onPress={() => router.navigate('/approvals')} style={[s.card, { backgroundColor: '#eef4fd', borderColor: '#cfe0fa' }]}>
          <Text style={{ fontWeight: '600', color: colors.brand }}>
            {waiting} request{waiting === 1 ? '' : 's'} waiting for your approval ›
          </Text>
        </Pressable>
      )}
      {!!tasks.data?.length && (
        <>
          <Pressable onPress={() => router.navigate('/tasks')} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: '600' }}>My open tasks ({tasks.data.length})</Text>
            <Text style={{ color: colors.brand, fontWeight: '600' }}>All ›</Text>
          </Pressable>
          {tasks.data.slice(0, 3).map((t) => <TaskRow key={t.id} t={t} />)}
        </>
      )}
      <Card title="Quick links">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {QUICK.map((q) => (
            <Pressable key={q.label} onPress={() => router.navigate(q.to)} style={{ backgroundColor: '#eef4fd', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8 }}>
              <Text style={{ color: colors.brand, fontWeight: '600' }}>{q.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      {!!balances.data?.length && (
        <Card title="Leave balance">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {balances.data.filter((b) => !b.leaveType.unlimited).map((b) => (
              <View key={b.leaveType.id} style={{ alignItems: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: '700' }}>{b.available}</Text>
                <Text style={[s.muted, { fontSize: 12 }]}>{b.leaveType.code}</Text>
              </View>
            ))}
          </View>
        </Card>
      )}
      <Card title="Reminders & updates">
        {!notes.data?.items.length && <Text style={s.muted}>You're all caught up.</Text>}
        {notes.data?.items.slice(0, 5).map((n) => (
          <View key={n.id} style={{ paddingVertical: 6 }}>
            <Text style={{ fontWeight: n.readAt ? '400' : '600' }}>{n.title}</Text>
            {n.body && <Text style={[s.muted, { fontSize: 13 }]}>{n.body}</Text>}
          </View>
        ))}
      </Card>
      <Card title="Announcements">
        <Text style={s.muted}>No announcements yet.</Text>
      </Card>
    </ScrollView>
  );
}
