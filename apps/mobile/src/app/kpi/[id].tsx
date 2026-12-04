import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { KPI_DIRECTION_LABELS, type KpiDetailDto } from '@bts/shared';
import { fmtDate, kpiValue, localToday } from '../../components/format';
import { Button, Card, ErrorText, Field, Row, s } from '../../components/ui';
import { ProgressBar } from '../../components/work';
import { http } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function KpiScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const kpi = useApi<KpiDetailDto>(id ? `/kpis/${id}` : null);
  const k = kpi.data;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'KPI' }} />
      <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={kpi.loading} onRefresh={kpi.reload} />}>
        <ErrorText>{kpi.error}</ErrorText>
        {k && (
          <>
            <Text style={s.h1}>{k.title}</Text>
            <Card>
              <Row label="Target" value={kpiValue(k.target, k.unit)} />
              <Row label="Current" value={kpiValue(k.actual, k.unit)} />
              <Row label="Direction" value={KPI_DIRECTION_LABELS[k.direction]} />
              <Row label="Weightage" value={`${k.weightage}%`} />
              <Row label="Period" value={`${fmtDate(k.periodStart)} – ${fmtDate(k.periodEnd)}`} />
              <Row label="Assigned by" value={k.assignedBy?.fullName} />
              <View style={{ marginTop: 10 }}><ProgressBar value={k.percent === null ? null : Math.min(100, k.percent)} /></View>
              {!!k.measurement && <Text style={[s.muted, { marginTop: 10 }]}>How it's measured: {k.measurement}</Text>}
              {!!k.description && <Text style={{ marginTop: 6, color: colors.text }}>{k.description}</Text>}
            </Card>
            {k.canUpdate && k.status === 'ACTIVE' && <ProgressForm k={k} onSaved={kpi.setData} />}
            <Card title="Progress history">
              {!k.updates.length && <Text style={s.muted}>No progress recorded yet.</Text>}
              {k.updates.map((u) => (
                <View key={u.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontWeight: '600' }}>{kpiValue(u.value, k.unit)} <Text style={[s.muted, { fontWeight: '400' }]}>on {fmtDate(u.date)}</Text></Text>
                  <Text style={[s.muted, { fontSize: 12 }]}>{u.byManager ? `Recorded by manager (${u.recordedBy})` : `Self-reported${u.recordedBy ? ` by ${u.recordedBy}` : ''}`}</Text>
                  {!!u.note && <Text style={{ marginTop: 4 }}>{u.note}</Text>}
                  {!!u.evidenceLink && <Text style={{ color: colors.brand, marginTop: 4 }} onPress={() => Linking.openURL(u.evidenceLink!)}>Evidence</Text>}
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ProgressForm({ k, onSaved }: { k: KpiDetailDto; onSaved(k: KpiDetailDto): void }) {
  const [value, setValue] = useState(k.actual?.toString() ?? '');
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const save = async () => {
    const n = Number(value);
    if (value.trim() === '' || Number.isNaN(n) || n < 0) return setError('Enter the current value as a number.');
    setBusy(true); setError(''); setDone(false);
    try {
      onSaved(await http.post<KpiDetailDto>(`/kpis/${k.id}/progress`, { value: n, note: note || null, evidenceLink: link || null, date: localToday() }));
      setNote(''); setLink(''); setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Record progress">
      <Field label={`Current value${k.unit ? ` (${k.unit})` : ''}, the total so far`} value={value} onChangeText={setValue} keyboardType="decimal-pad" />
      <Field label="Note (optional)" value={note} onChangeText={setNote} multiline />
      <Field label="Evidence link (optional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />
      <ErrorText>{error}</ErrorText>
      {done && <Text style={{ color: colors.ok, marginBottom: 6 }}>Saved.</Text>}
      <Button label="Save progress" onPress={save} busy={busy} />
    </Card>
  );
}
