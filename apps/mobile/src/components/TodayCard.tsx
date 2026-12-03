import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { WORK_MODES, type TodayAttendance, type WorkMode } from '@bts/shared';
import { http } from '../lib/api';
import { colors } from '../lib/theme';
import { DAY_COLORS, dayLabel, fmtMinutes } from './format';
import { Pill } from './Pill';
import { Button, Card, ErrorText, s } from './ui';

const MODE_LABEL: Record<WorkMode, string> = { OFFICE: 'Office', REMOTE: 'Work from home', HYBRID: 'Hybrid', SITE: 'Site' };

export function TodayCard({ today, onChange }: { today: TodayAttendance | null; onChange(): void }) {
  const [mode, setMode] = useState<WorkMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!today) return <Card title="Today's attendance"><Text style={s.muted}>Loading…</Text></Card>;
  const r = today.record;

  const act = async (path: string, body?: object) => {
    setBusy(true);
    setError('');
    try {
      await http.post(path, body);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const modes = WORK_MODES.filter((m) => m !== 'REMOTE' || today.allowWorkFromHome);
  return (
    <Card title={`Today · ${new Date(`${today.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`}>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
        {r && r.status !== 'UPCOMING' && <Pill label={dayLabel(r.status)} color={DAY_COLORS[r.status] ?? colors.muted} />}
        {r?.isLate && <Pill label="Late" color={colors.warn} />}
        {today.holidayName && <Pill label={today.holidayName} color={colors.muted} />}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
        {[['Check in', r?.checkIn ?? '—'], ['Check out', r?.checkOut ?? '—'], ['Worked', fmtMinutes(r?.workedMinutes ?? null)]].map(([k, v]) => (
          <View key={k}>
            <Text style={[s.muted, { fontSize: 12 }]}>{k}</Text>
            <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>{v}</Text>
          </View>
        ))}
      </View>
      <Text style={[s.muted, { fontSize: 12, marginBottom: 6 }]}>Shift {today.shift.start}–{today.shift.end}</Text>
      {today.onLeave ? (
        <Text style={s.muted}>You are on leave today.</Text>
      ) : !r?.checkIn ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
            {modes.map((m) => (
              <Pressable key={m} onPress={() => setMode(mode === m ? null : m)}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: mode === m ? colors.brand : colors.border, backgroundColor: mode === m ? '#eef4fd' : '#fff' }}>
                <Text style={{ color: mode === m ? colors.brand : colors.text, fontSize: 13 }}>{MODE_LABEL[m]}</Text>
              </Pressable>
            ))}
          </View>
          <Button label="Check in" busy={busy} onPress={() => act('/attendance/check-in', mode ? { workMode: mode } : {})} />
        </>
      ) : !r.checkOut ? (
        <Button label="Check out" busy={busy} onPress={() => act('/attendance/check-out')} />
      ) : (
        <Text style={s.muted}>Done for today.</Text>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
