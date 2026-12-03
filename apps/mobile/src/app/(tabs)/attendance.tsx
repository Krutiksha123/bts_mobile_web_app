import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { AttendanceMonth, CorrectionDto, TodayAttendance } from '@bts/shared';
import { DAY_COLORS, REQUEST_COLORS, dayLabel, fmtDate, fmtMinutes } from '../../components/format';
import { Pill } from '../../components/Pill';
import { TodayCard } from '../../components/TodayCard';
import { Button, Card, ErrorText, Field, s } from '../../components/ui';
import { http } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

const shift = (m: string, d: number) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + d, 1)).toISOString().slice(0, 7);
};

export default function Attendance() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const today = useApi<TodayAttendance>('/attendance/today');
  const data = useApi<AttendanceMonth>(`/attendance/me?month=${month}`);
  const corrections = useApi<CorrectionDto[]>('/attendance/corrections?view=mine');
  const [showForm, setShowForm] = useState(false);
  const reload = () => { today.reload(); data.reload(); corrections.reload(); };
  const sum = data.data?.summary;
  const current = new Date().toISOString().slice(0, 7);
  const todayStr = today.data?.date ?? new Date().toLocaleDateString('en-CA');

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={data.loading} onRefresh={reload} />}>
      <ErrorText>{today.error || data.error}</ErrorText>
      <TodayCard today={today.data} onChange={reload} />

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Pressable onPress={() => setMonth(shift(month, -1))} hitSlop={10}><Text style={{ color: colors.brand, fontSize: 18 }}>‹</Text></Pressable>
          <Text style={{ fontWeight: '600', fontSize: 15 }}>{new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Pressable disabled={month >= current} onPress={() => setMonth(shift(month, 1))} hitSlop={10}>
            <Text style={{ color: month >= current ? colors.border : colors.brand, fontSize: 18 }}>›</Text>
          </Pressable>
        </View>
        {sum && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            {[['Attendance', sum.attendancePercent === null ? '—' : `${sum.attendancePercent}%`], ['Present', sum.present], ['Late', sum.late], ['Absent', sum.absent], ['Leave', sum.onLeave]].map(([k, v]) => (
              <View key={String(k)} style={{ alignItems: 'center' }}>
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{v}</Text>
                <Text style={[s.muted, { fontSize: 11 }]}>{k}</Text>
              </View>
            ))}
          </View>
        )}
        {data.data?.days.filter((d) => d.date <= todayStr).slice().reverse().map((d) => (
          <View key={d.date} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={{ width: 82, color: colors.text }}>{fmtDate(d.date, { weekday: 'short', day: 'numeric' })}</Text>
            <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
              <Pill label={dayLabel(d.status)} color={DAY_COLORS[d.status] ?? colors.muted} />
              {d.isLate && <Pill label="Late" color={colors.warn} />}
            </View>
            <Text style={[s.muted, { fontSize: 12 }]}>{d.checkIn ? `${d.checkIn}–${d.checkOut ?? '…'}` : ''}{d.workedMinutes !== null ? `  ${fmtMinutes(d.workedMinutes)}` : ''}</Text>
          </View>
        ))}
      </Card>

      <Card title="Attendance corrections">
        {corrections.data?.slice(0, 5).map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text>{fmtDate(c.date)} · {[c.requestedCheckIn && `in ${c.requestedCheckIn}`, c.requestedCheckOut && `out ${c.requestedCheckOut}`].filter(Boolean).join(', ')}</Text>
            <Pill label={c.status[0] + c.status.slice(1).toLowerCase()} color={REQUEST_COLORS[c.status]} />
          </View>
        ))}
        {!corrections.data?.length && !showForm && <Text style={[s.muted, { marginBottom: 6 }]}>Missed a check-in or check-out? Ask your manager to correct it.</Text>}
        {showForm ? <CorrectionForm onDone={() => { setShowForm(false); reload(); }} /> : <Button label="Request a correction" variant="ghost" onPress={() => setShowForm(true)} />}
      </Card>
    </ScrollView>
  );
}

function CorrectionForm({ onDone }: { onDone(): void }) {
  const [date, setDate] = useState('');
  const [inT, setIn] = useState('');
  const [outT, setOut] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await http.post('/attendance/corrections', { date, requestedCheckIn: inT || null, requestedCheckOut: outT || null, reason });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View>
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-12-02" keyboardType="numbers-and-punctuation" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Check in (HH:MM)" value={inT} onChangeText={setIn} placeholder="09:30" keyboardType="numbers-and-punctuation" /></View>
        <View style={{ flex: 1 }}><Field label="Check out (HH:MM)" value={outT} onChangeText={setOut} placeholder="18:30" keyboardType="numbers-and-punctuation" /></View>
      </View>
      <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Forgot to check out" />
      <ErrorText>{error}</ErrorText>
      <Button label="Send request" busy={busy} onPress={submit} />
    </View>
  );
}
