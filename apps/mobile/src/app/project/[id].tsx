import { Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { PROJECT_STATUS_LABELS, type ProjectDto, type TaskDto } from '@bts/shared';
import { fmtDate } from '../../components/format';
import { Pill } from '../../components/Pill';
import { Card, ErrorText, Row, s } from '../../components/ui';
import { ProgressBar, TaskRow } from '../../components/work';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useApi<ProjectDto>(id ? `/projects/${id}` : null);
  const tasks = useApi<TaskDto[]>(id ? `/tasks?view=team&projectId=${id}&status=open` : null);
  const p = project.data;
  const reload = () => { project.reload(); tasks.reload(); };
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={project.loading} onRefresh={reload} />}>
      <Stack.Screen options={{ title: p?.code ?? 'Project' }} />
      <ErrorText>{project.error}</ErrorText>
      {p && (
        <>
          <Text style={s.h1}>{p.name}</Text>
          <Card>
            <Row label="Status" value={PROJECT_STATUS_LABELS[p.status]} />
            <Row label="Owner" value={p.owner?.fullName} />
            <Row label="Client" value={p.client} />
            <Row label="Dates" value={[p.startDate && fmtDate(p.startDate), p.endDate && fmtDate(p.endDate)].filter(Boolean).join(' – ')} />
            <View style={{ marginTop: 10 }}><ProgressBar value={p.progress.percent} /></View>
            <Text style={[s.muted, { fontSize: 12, marginTop: 6 }]}>{p.progress.completedTasks} of {p.progress.totalTasks} tasks done · {p.progress.overdueTasks} overdue</Text>
          </Card>
          <Card title="Milestones">
            {!p.milestones.length && <Text style={s.muted}>No milestones.</Text>}
            {p.milestones.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 8 }}>
                <View style={{ flexShrink: 1 }}>
                  <Text style={{ fontWeight: '600' }}>{m.title}</Text>
                  <Text style={[s.muted, { fontSize: 12 }]}>{m.dueDate ? `Due ${fmtDate(m.dueDate)}` : 'No due date'} · {m.completedTaskCount}/{m.taskCount} tasks</Text>
                </View>
                <Pill label={m.completedAt ? 'Done' : m.delayed ? 'Delayed' : 'Open'} color={m.completedAt ? colors.ok : m.delayed ? colors.danger : colors.muted} />
              </View>
            ))}
          </Card>
          <Card title={`Team (${p.members.length})`}>
            {p.members.map((m) => <Text key={m.id} style={{ paddingVertical: 3 }}>{m.fullName}{m.role ? <Text style={s.muted}> · {m.role}</Text> : null}</Text>)}
          </Card>
          <Text style={[s.h1, { fontSize: 17 }]}>Open tasks</Text>
          {tasks.data && !tasks.data.length && <Card><Text style={s.muted}>No open tasks you can see.</Text></Card>}
          {tasks.data?.map((t) => <TaskRow key={t.id} t={t} showOwner />)}
        </>
      )}
    </ScrollView>
  );
}
