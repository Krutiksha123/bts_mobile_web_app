import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { ONBOARDING_OWNER_LABELS, type OnboardingDto, type OnboardingItemDto } from '@bts/shared';
import { fmtDate } from '../components/format';
import { Pill } from '../components/Pill';
import { Button, Card, ErrorText, s } from '../components/ui';
import { ProgressBar } from '../components/work';
import { http } from '../lib/api';
import { colors } from '../lib/theme';
import { useApi } from '../lib/useApi';

export default function MyOnboarding() {
  const c = useApi<OnboardingDto>('/onboarding/me');
  useFocusEffect(useCallback(() => { c.reload(); }, [c.reload]));
  const d = c.data;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={c.loading} onRefresh={c.reload} />}>
      <Stack.Screen options={{ title: 'Joining checklist' }} />
      {!!c.error && <Card><Text style={s.muted}>{/not found|no onboarding/i.test(c.error) ? 'You have no joining checklist.' : c.error}</Text></Card>}
      {d && (
        <>
          <Card>
            <Text style={{ fontWeight: '600', marginBottom: 6 }}>{d.completedAt ? 'All done. Welcome aboard!' : `${d.done} of ${d.total} done`}</Text>
            <ProgressBar value={d.percent} />
            {d.overdue > 0 && <Text style={{ color: colors.danger, marginTop: 6 }}>{d.overdue} overdue</Text>}
          </Card>
          {d.items.map((i) => <Item key={i.id} i={i} onSaved={c.setData} />)}
          <Text style={[s.muted, { fontSize: 12 }]}>Documents are uploaded on the web portal under Onboarding. HR verifies them.</Text>
        </>
      )}
    </ScrollView>
  );
}

const STATUS = { PENDING: ['To do', colors.muted], SUBMITTED: ['Submitted, awaiting HR', colors.warn], DONE: ['Done', colors.ok] } as const;

function Item({ i, onSaved }: { i: OnboardingItemDto; onSaved(d: OnboardingDto): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = async (status: OnboardingItemDto['status']) => {
    setBusy(true); setError('');
    try { onSaved(await http.patch<OnboardingDto>(`/onboarding/items/${i.id}`, { status })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const [label, color] = STATUS[i.status];
  return (
    <View style={s.card}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{i.title}</Text>
        <Pill label={label} color={color} />
      </View>
      <Text style={[s.muted, { fontSize: 12 }, i.overdue && { color: colors.danger }]}>
        {ONBOARDING_OWNER_LABELS[i.owner]}{i.isDocument ? ' · document' : ''}{i.dueDate ? ` · due ${fmtDate(i.dueDate)}` : ''}{i.overdue ? ' · overdue' : ''}
      </Text>
      {!!i.description && <Text style={{ marginTop: 6 }}>{i.description}</Text>}
      {!!i.fileName && <Text style={[s.muted, { fontSize: 12, marginTop: 4 }]}>File: {i.fileName}</Text>}
      {!!i.doneBy && i.status === 'DONE' && <Text style={[s.muted, { fontSize: 12, marginTop: 4 }]}>Done by {i.doneBy}</Text>}
      <ErrorText>{error}</ErrorText>
      {i.canAct && !i.isDocument && i.status === 'PENDING' && <Button label="Mark done" busy={busy} onPress={() => set('DONE')} />}
      {i.canAct && !i.isDocument && i.status === 'DONE' && <Button label="Undo" variant="ghost" busy={busy} onPress={() => set('PENDING')} />}
      {i.canAct && i.isDocument && i.status === 'PENDING' && i.hasFile && <Button label="Submit for HR check" busy={busy} onPress={() => set('SUBMITTED')} />}
    </View>
  );
}
