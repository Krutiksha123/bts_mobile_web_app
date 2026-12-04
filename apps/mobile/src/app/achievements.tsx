import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_CATEGORY_LABELS, type AchievementCategory, type AchievementDto } from '@bts/shared';
import { fmtDate, localToday } from '../components/format';
import { Pill } from '../components/Pill';
import { Button, Card, ErrorText, Field, s } from '../components/ui';
import { Chips } from '../components/work';
import { http } from '../lib/api';
import { colors } from '../lib/theme';
import { useApi } from '../lib/useApi';

type View_ = 'wall' | 'mine';
const STATUS_COLOR = { PENDING: colors.warn, APPROVED: colors.ok, REJECTED: colors.danger } as const;

export default function Achievements() {
  const [view, setView] = useState<View_>('wall');
  const [adding, setAdding] = useState(false);
  const list = useApi<AchievementDto[]>(`/achievements?view=${view}`);
  useFocusEffect(useCallback(() => { list.reload(); }, [list.reload]));
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'Achievements' }} />
      <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} />}>
        {adding
          ? <AddForm onDone={(saved) => { setAdding(false); if (saved) { setView('mine'); list.reload(); } }} />
          : <Button label="Add my achievement" onPress={() => setAdding(true)} />}
        <View style={{ height: 12 }} />
        <Chips<View_> options={[{ id: 'wall', label: 'Recognition wall' }, { id: 'mine', label: 'Mine' }]} value={view} onChange={setView} />
        <ErrorText>{list.error}</ErrorText>
        {list.data && !list.data.length && <Card><Text style={s.muted}>{view === 'mine' ? 'You have not added any achievements yet.' : 'No achievements yet.'}</Text></Card>}
        {list.data?.map((a) => (
          <View key={a.id} style={s.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <Pill label={ACHIEVEMENT_CATEGORY_LABELS[a.category]} color={colors.brand} />
              {view === 'mine' && <Pill label={a.status[0] + a.status.slice(1).toLowerCase()} color={STATUS_COLOR[a.status]} />}
            </View>
            <Text style={{ fontWeight: '600', fontSize: 15 }}>{a.title}</Text>
            <Text style={[s.muted, { fontSize: 12, marginBottom: 4 }]}>{a.employee.fullName}{a.employee.department ? ` · ${a.employee.department}` : ''} · {fmtDate(a.date)}</Text>
            {!!a.description && <Text>{a.description}</Text>}
            {!!a.evidenceLink && <Text style={{ color: colors.brand, marginTop: 4 }} onPress={() => Linking.openURL(a.evidenceLink!)}>Evidence</Text>}
            {!!a.createdBy && a.createdBy.id !== a.employee.id && <Text style={[s.muted, { fontSize: 12, marginTop: 4 }]}>Recognised by {a.createdBy.fullName}</Text>}
            {!!a.reviewNote && <Text style={{ fontSize: 13, marginTop: 4 }}>Reviewer: {a.reviewNote}</Text>}
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AddForm({ onDone }: { onDone(saved: boolean): void }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AchievementCategory>('OTHER');
  const [date, setDate] = useState(localToday());
  const [description, setDescription] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (title.trim().length < 3) return setError('Give it a title of at least 3 characters.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Enter the date as YYYY-MM-DD.');
    setBusy(true); setError('');
    try {
      await http.post('/achievements', { title: title.trim(), category, date, description: description || null, evidenceLink: link || null });
      onDone(true);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Card title="Add an achievement">
      <Field label="Title" value={title} onChangeText={setTitle} />
      <Text style={s.label}>Category</Text>
      <Chips<AchievementCategory> options={ACHIEVEMENT_CATEGORIES.map((c) => ({ id: c, label: ACHIEVEMENT_CATEGORY_LABELS[c] }))} value={category} onChange={setCategory} />
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
      <Field label="Evidence link (optional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />
      <Text style={[s.muted, { fontSize: 12 }]}>Your manager reviews it before it appears on the recognition wall.</Text>
      <ErrorText>{error}</ErrorText>
      <Button label="Submit for review" onPress={save} busy={busy} />
      <Button label="Cancel" variant="ghost" onPress={() => onDone(false)} />
    </Card>
  );
}
