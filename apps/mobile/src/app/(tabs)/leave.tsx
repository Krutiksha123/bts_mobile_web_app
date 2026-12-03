import { useState } from 'react';
import { Alert, Platform, Pressable, RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import type { HolidayDto, LeaveBalanceDto, LeaveRequestDto, LeaveTypeDto } from '@bts/shared';
import { REQUEST_COLORS, fmtDate, fmtRange } from '../../components/format';
import { Pill } from '../../components/Pill';
import { Button, Card, ErrorText, Field, s } from '../../components/ui';
import { http } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function Leave() {
  const balances = useApi<LeaveBalanceDto[]>('/leave/balances/me');
  const requests = useApi<LeaveRequestDto[]>('/leave/requests?view=mine');
  const holidays = useApi<HolidayDto[]>('/holidays');
  const [applying, setApplying] = useState(false);
  const reload = () => { balances.reload(); requests.reload(); };
  const today = new Date().toLocaleDateString('en-CA');

  const cancel = (r: LeaveRequestDto) => {
    const go = async () => {
      try {
        await http.post(`/leave/requests/${r.id}/cancel`);
        reload();
      } catch (e) {
        Alert.alert('Could not cancel', (e as Error).message);
      }
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Cancel leave?', `${r.leaveType.name}, ${fmtRange(r.startDate, r.endDate, r.halfDay)}`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel leave', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={balances.loading} onRefresh={reload} />}>
      <ErrorText>{balances.error || requests.error}</ErrorText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        {balances.data?.map((b) => (
          <View key={b.leaveType.id} style={[s.card, { flexBasis: '47%', flexGrow: 1, marginBottom: 0, padding: 12 }]}>
            <Text style={[s.muted, { fontSize: 12 }]}>{b.leaveType.name}</Text>
            <Text style={{ fontSize: 24, fontWeight: '700' }}>{b.available === null ? '∞' : b.available}</Text>
            <Text style={[s.muted, { fontSize: 11 }]}>{b.used} used{b.pending ? ` · ${b.pending} pending` : ''}</Text>
          </View>
        ))}
      </View>

      {applying ? (
        <ApplyForm balances={balances.data ?? []} onDone={() => { setApplying(false); reload(); }} onCancel={() => setApplying(false)} />
      ) : (
        <Button label="Apply for leave" onPress={() => setApplying(true)} />
      )}

      <View style={{ height: 12 }} />
      <Card title="My requests">
        {!requests.data?.length && <Text style={s.muted}>No leave requests yet.</Text>}
        {requests.data?.map((r) => (
          <View key={r.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '600' }}>{r.leaveType.name} · {r.days} day{r.days === 1 ? '' : 's'}</Text>
              <Pill label={r.status[0] + r.status.slice(1).toLowerCase()} color={REQUEST_COLORS[r.status]} />
            </View>
            <Text style={[s.muted, { fontSize: 13, marginTop: 2 }]}>{fmtRange(r.startDate, r.endDate, r.halfDay)} · {r.approver?.fullName ?? 'HR'}</Text>
            {r.decisionNote && <Text style={{ fontSize: 13, marginTop: 2 }}>Note: {r.decisionNote}</Text>}
            {(r.status === 'PENDING' || (r.status === 'APPROVED' && r.startDate > today)) && (
              <Pressable onPress={() => cancel(r)} hitSlop={8}><Text style={{ color: colors.danger, marginTop: 6 }}>Cancel</Text></Pressable>
            )}
          </View>
        ))}
      </Card>

      <Card title="Upcoming holidays">
        {holidays.data?.filter((h) => h.date >= today).slice(0, 6).map((h) => (
          <Text key={h.id} style={{ paddingVertical: 4 }}>{fmtDate(h.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {h.name}</Text>
        ))}
        {!holidays.data?.some((h) => h.date >= today) && <Text style={s.muted}>No more holidays this year.</Text>}
      </Card>
    </ScrollView>
  );
}

function ApplyForm({ balances, onDone, onCancel }: { balances: LeaveBalanceDto[]; onDone(): void; onCancel(): void }) {
  const types = useApi<LeaveTypeDto[]>('/leave/types');
  const [typeId, setTypeId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const type = types.data?.find((t) => t.id === typeId);
  const bal = balances.find((b) => b.leaveType.id === typeId);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await http.post<LeaveRequestDto>('/leave/requests', { leaveTypeId: typeId, startDate: start, endDate: halfDay || !end ? start : end, halfDay, reason });
      if (Platform.OS !== 'web') Alert.alert('Leave requested', `Sent to ${r.approver?.fullName ?? 'HR'} (${r.days} day${r.days === 1 ? '' : 's'}).`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Apply for leave">
      <Text style={s.label}>Leave type</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        {types.data?.map((t) => (
          <Pressable key={t.id} onPress={() => setTypeId(t.id)}
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: typeId === t.id ? colors.brand : colors.border, backgroundColor: typeId === t.id ? '#eef4fd' : '#fff' }}>
            <Text style={{ color: typeId === t.id ? colors.brand : colors.text, fontSize: 13 }}>{t.name}</Text>
          </Pressable>
        ))}
      </View>
      {bal && <Text style={[s.muted, { fontSize: 12, marginBottom: 10 }]}>{bal.available === null ? 'No limit (unpaid)' : `${bal.available} day(s) available`}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="From (YYYY-MM-DD)" value={start} onChangeText={setStart} placeholder="2026-12-15" keyboardType="numbers-and-punctuation" /></View>
        {!halfDay && <View style={{ flex: 1 }}><Field label="To" value={end} onChangeText={setEnd} placeholder={start || 'same day'} keyboardType="numbers-and-punctuation" /></View>}
      </View>
      {type?.allowHalfDay && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Text>Half day</Text>
          <Switch value={halfDay} onValueChange={setHalfDay} />
        </View>
      )}
      <Field label="Reason" value={reason} onChangeText={setReason} multiline />
      <Text style={[s.muted, { fontSize: 12 }]}>Weekends and company holidays are not counted.</Text>
      <ErrorText>{error}</ErrorText>
      <Button label="Submit" busy={busy} onPress={submit} />
      <Button label="Cancel" variant="ghost" onPress={onCancel} />
    </Card>
  );
}
