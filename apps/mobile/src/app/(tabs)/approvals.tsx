import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import type { CorrectionDto, LeaveRequestDto } from '@bts/shared';
import { fmtDate, fmtRange } from '../../components/format';
import { Card, ErrorText, s } from '../../components/ui';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

type Decision = 'APPROVE' | 'REJECT';

/** Pending leave and attendance corrections for Team Leaders, HODs and HR. */
export default function Approvals() {
  const { user } = useAuth();
  const p = user?.permissions ?? [];
  const canLeave = p.includes('leave.approve') || p.includes('leave.manage');
  const canAtt = p.includes('attendance.review') || p.includes('attendance.manage');
  const leave = useApi<LeaveRequestDto[]>(canLeave ? '/leave/requests?view=approvals&status=PENDING' : null);
  const corr = useApi<CorrectionDto[]>(canAtt ? '/attendance/corrections?view=review&status=PENDING' : null);
  const reload = useCallback(() => { leave.reload(); corr.reload(); }, [leave.reload, corr.reload]);
  useFocusEffect(reload);

  const empty = !leave.data?.length && !corr.data?.length;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={leave.loading || corr.loading} onRefresh={reload} />}>
      <ErrorText>{leave.error || corr.error}</ErrorText>
      {empty && !leave.loading && !corr.loading && <Card><Text style={s.muted}>Nothing waiting for you. Pull down to refresh.</Text></Card>}

      {!!leave.data?.length && <Text style={[s.h1, { fontSize: 17 }]}>Leave requests ({leave.data.length})</Text>}
      {leave.data?.map((r) => (
        <DecisionCard
          key={r.id}
          title={`${r.employee.fullName} · ${r.leaveType.name}`}
          lines={[`${fmtRange(r.startDate, r.endDate, r.halfDay)} · ${r.days} day${r.days === 1 ? '' : 's'}`, r.reason, `Applied ${fmtDate(r.createdAt.slice(0, 10))}`]}
          onDecide={(decision, note) => http.patch(`/leave/requests/${r.id}/decision`, { decision, note }).then(reload)}
        />
      ))}

      {!!corr.data?.length && <Text style={[s.h1, { fontSize: 17, marginTop: 8 }]}>Attendance corrections ({corr.data.length})</Text>}
      {corr.data?.map((c) => (
        <DecisionCard
          key={c.id}
          title={`${c.employee.fullName} · ${fmtDate(c.date, { weekday: 'short', day: 'numeric', month: 'short' })}`}
          lines={[[c.requestedCheckIn && `Check in ${c.requestedCheckIn}`, c.requestedCheckOut && `Check out ${c.requestedCheckOut}`].filter(Boolean).join(' · '), c.reason]}
          onDecide={(decision, note) => http.patch(`/attendance/corrections/${c.id}/decision`, { decision, note }).then(reload)}
        />
      ))}
    </ScrollView>
  );
}

function DecisionCard({ title, lines, onDecide }: { title: string; lines: string[]; onDecide(d: Decision, note?: string): Promise<unknown> }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState('');

  const decide = async (d: Decision) => {
    setBusy(d);
    setError('');
    try {
      await onDecide(d, note.trim() || undefined);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const btn = (label: string, onPress: () => void, primary: boolean, busyFlag: boolean) => (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={!!busy}
      style={{ flex: 1, paddingVertical: 11, borderRadius: 8, alignItems: 'center', backgroundColor: primary ? colors.brand : '#fff', borderWidth: 1, borderColor: primary ? colors.brand : colors.border, opacity: busy && !busyFlag ? 0.5 : 1 }}>
      <Text style={{ color: primary ? '#fff' : colors.text, fontWeight: '600' }}>{busyFlag ? '…' : label}</Text>
    </Pressable>
  );

  return (
    <Card>
      <Text style={{ fontWeight: '600', fontSize: 15, marginBottom: 4 }}>{title}</Text>
      {lines.filter(Boolean).map((l, i) => <Text key={i} style={[i === 0 ? {} : s.muted, { fontSize: 14, marginBottom: 2 }]}>{l}</Text>)}
      {rejecting && (
        <TextInput value={note} onChangeText={setNote} placeholder="Reason (shown to the employee)" placeholderTextColor={colors.muted} style={[s.input, { marginTop: 8 }]} autoFocus />
      )}
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {rejecting ? (
          <>
            {btn('Back', () => setRejecting(false), false, false)}
            {btn('Confirm reject', () => decide('REJECT'), true, busy === 'REJECT')}
          </>
        ) : (
          <>
            {btn('Reject', () => setRejecting(true), false, false)}
            {btn('Approve', () => decide('APPROVE'), true, busy === 'APPROVE')}
          </>
        )}
      </View>
    </Card>
  );
}
