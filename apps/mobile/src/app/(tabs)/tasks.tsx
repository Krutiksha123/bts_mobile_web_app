import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { TaskDto, TaskSummaryDto } from '@bts/shared';
import { Card, ErrorText, s } from '../../components/ui';
import { Chips, TaskRow } from '../../components/work';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

type Filter = 'open' | 'COMPLETED' | 'team';

export default function Tasks() {
  const { user } = useAuth();
  const manager = user?.scope !== 'SELF';
  const [filter, setFilter] = useState<Filter>('open');
  const path = filter === 'team' ? '/tasks?view=team&status=open' : `/tasks?view=mine&status=${filter}`;
  const list = useApi<TaskDto[]>(path);
  const summary = useApi<TaskSummaryDto>('/tasks/summary');
  const reload = useCallback(() => { list.reload(); summary.reload(); }, [list.reload, summary.reload]);
  useFocusEffect(reload);
  const sm = summary.data;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={list.loading} onRefresh={reload} />}>
      {sm && (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <Stat label="Open" value={sm.notStarted + sm.inProgress + sm.blocked + sm.submitted} />
          <Stat label="Overdue" value={sm.overdue} warn={sm.overdue > 0} />
          <Stat label="Need update" value={sm.noUpdateToday} warn={sm.noUpdateToday > 0} />
        </View>
      )}
      <Chips<Filter>
        options={[{ id: 'open', label: 'Open' }, { id: 'COMPLETED', label: 'Completed' }, ...(manager ? [{ id: 'team' as const, label: 'Team' }] : [])]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{list.error}</ErrorText>
      {list.data && !list.data.length && (
        <Card><Text style={s.muted}>{filter === 'open' ? 'No open tasks. Pull down to refresh.' : 'Nothing here yet.'}</Text></Card>
      )}
      {list.data?.map((t) => <TaskRow key={t.id} t={t} showOwner={filter === 'team'} />)}
      <LinkCard label="My projects" to="/projects" />
      <LinkCard label="My KPIs" to="/kpis" />
      <LinkCard label="Achievements" to="/achievements" />
    </ScrollView>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <View style={[s.card, { flex: 1, marginBottom: 0, alignItems: 'center', paddingVertical: 12 }]}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: warn ? colors.warn : colors.text }}>{value}</Text>
      <Text style={[s.muted, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

function LinkCard({ label, to }: { label: string; to: '/projects' | '/kpis' | '/achievements' }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(to)} style={[s.card, { backgroundColor: '#eef4fd', borderColor: '#cfe0fa' }]}>
      <Text style={{ fontWeight: '600', color: colors.brand }}>{label} ›</Text>
    </Pressable>
  );
}
