import { router, Stack } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { PROJECT_STATUS_LABELS, type ProjectSummaryDto } from '@bts/shared';
import { fmtDate } from '../components/format';
import { Pill } from '../components/Pill';
import { Card, ErrorText, s } from '../components/ui';
import { ProgressBar } from '../components/work';
import { colors } from '../lib/theme';
import { useApi } from '../lib/useApi';

export default function Projects() {
  const list = useApi<ProjectSummaryDto[]>('/projects?mine=true');
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} />}>
      <Stack.Screen options={{ title: 'My projects' }} />
      <ErrorText>{list.error}</ErrorText>
      {list.data && !list.data.length && <Card><Text style={s.muted}>You're not on any projects yet.</Text></Card>}
      {list.data?.map((p) => (
        <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{p.name}</Text>
            <Pill label={PROJECT_STATUS_LABELS[p.status]} color={p.status === 'ACTIVE' ? colors.brand : colors.muted} />
          </View>
          <Text style={[s.muted, { fontSize: 12, marginBottom: 8 }]}>{p.code}{p.owner ? ` · ${p.owner.fullName}` : ''}{p.endDate ? ` · ends ${fmtDate(p.endDate)}` : ''}</Text>
          <ProgressBar value={p.progress.percent} />
          <Text style={[s.muted, { fontSize: 12, marginTop: 6 }]}>
            {p.progress.openTasks} open · {p.progress.overdueTasks} overdue · milestones {p.progress.milestonesDone}/{p.progress.milestonesTotal}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
