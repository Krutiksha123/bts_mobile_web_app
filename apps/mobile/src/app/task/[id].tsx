import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { OWNER_TASK_STATUSES, TASK_STATUS_LABELS, type DailyUpdateDto, type TaskDetailDto, type TaskStatus } from '@bts/shared';
import { fmtDate, localToday, PRIORITY_COLORS, TASK_COLORS } from '../../components/format';
import { Pill } from '../../components/Pill';
import { Button, Card, ErrorText, Field, Row, s } from '../../components/ui';
import { Chips, ProgressBar } from '../../components/work';
import { http } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const task = useApi<TaskDetailDto>(id ? `/tasks/${id}` : null);
  const t = task.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t ? `Task #${t.number}` : 'Task' }} />
      <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={task.loading} onRefresh={task.reload} />}>
        <ErrorText>{task.error}</ErrorText>
        {t && (
          <>
            <Text style={s.h1}>{t.title}</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              <Pill label={TASK_STATUS_LABELS[t.status]} color={TASK_COLORS[t.status]} />
              <Pill label={t.priority[0] + t.priority.slice(1).toLowerCase()} color={PRIORITY_COLORS[t.priority]} />
              {t.overdue && <Pill label="Overdue" color={colors.danger} />}
            </View>
            <Card>
              <Row label="Owner" value={t.owner.fullName} />
              <Row label="Assigned by" value={t.createdBy?.fullName} />
              <Row label="Project" value={t.project ? `${t.project.code} · ${t.project.name}` : null} />
              <Row label="Milestone" value={t.milestone?.title} />
              <Row label="Due" value={t.dueDate ? fmtDate(t.dueDate, { day: 'numeric', month: 'short', year: 'numeric' }) : null} />
              <View style={{ marginTop: 10 }}><ProgressBar value={t.progress} /></View>
              {t.description && <Text style={{ marginTop: 10, color: colors.text }}>{t.description}</Text>}
            </Card>

            {t.canUpdate && t.status !== 'CANCELLED' && <UpdateForm t={t} onSaved={task.setData} />}

            <Card title="Daily updates">
              {!t.updates.length && <Text style={s.muted}>No updates yet.</Text>}
              {t.updates.map((u) => <UpdateItem key={u.id} u={u} canReview={t.canEdit} onReviewed={task.reload} />)}
            </Card>

            <Comments t={t} onSaved={task.setData} />

            {!!t.attachments.length && (
              <Card title="Files and links">
                {t.attachments.map((a) => (
                  <View key={a.id} style={{ paddingVertical: 6 }}>
                    {a.isFile ? (
                      <Text>{a.name} <Text style={s.muted}>(open on the web portal)</Text></Text>
                    ) : (
                      <Text style={{ color: colors.brand }} onPress={() => a.url && Linking.openURL(a.url)}>{a.name}</Text>
                    )}
                    <Text style={[s.muted, { fontSize: 12 }]}>{a.uploadedBy}</Text>
                  </View>
                ))}
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function UpdateForm({ t, onSaved }: { t: TaskDetailDto; onSaved(t: TaskDetailDto): void }) {
  const todays = t.updates.find((u) => u.date === localToday());
  const [workDone, setWorkDone] = useState(todays?.workDone ?? '');
  const [nextSteps, setNextSteps] = useState(todays?.nextSteps ?? '');
  const [blockers, setBlockers] = useState(todays?.blockers ?? '');
  const [status, setStatus] = useState<TaskStatus>(todays?.status ?? (t.status === 'NOT_STARTED' ? 'IN_PROGRESS' : t.status));
  const [progress, setProgress] = useState(String(todays?.progress ?? t.progress));
  const [hours, setHours] = useState(todays?.hoursSpent?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const submit = async () => {
    setBusy(true); setError(''); setSaved(false);
    try {
      const pct = Number(progress);
      const hrs = Number(hours.replace(',', '.'));
      if (progress !== '' && (Number.isNaN(pct) || pct < 0 || pct > 100)) throw new Error('Progress must be between 0 and 100.');
      if (hours !== '' && (Number.isNaN(hrs) || hrs < 0 || hrs > 24)) throw new Error('Hours must be between 0 and 24.');
      onSaved(await http.post<TaskDetailDto>(`/tasks/${t.id}/updates`, {
        workDone, nextSteps: nextSteps || null, blockers: blockers || null, status,
        progress: progress === '' ? undefined : Math.round(pct), hoursSpent: hours === '' ? null : Math.round(hrs * 10) / 10,
      }));
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={todays ? "Edit today's update" : "Today's update"}>
      <Field label="Work done today" value={workDone} onChangeText={setWorkDone} multiline style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} />
      <Field label="Next steps (optional)" value={nextSteps} onChangeText={setNextSteps} multiline />
      <Field label="Blockers (optional)" value={blockers} onChangeText={setBlockers} multiline />
      <Text style={s.label}>Status</Text>
      <Chips<TaskStatus> options={OWNER_TASK_STATUSES.map((x) => ({ id: x, label: TASK_STATUS_LABELS[x] }))} value={status} onChange={setStatus} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Progress %" value={status === 'COMPLETED' ? '100' : progress} editable={status !== 'COMPLETED'} onChangeText={setProgress} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Hours spent" value={hours} onChangeText={setHours} keyboardType="decimal-pad" />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {saved && <Text style={{ color: colors.ok, marginBottom: 6 }}>Update saved.</Text>}
      <Button label={todays ? 'Save changes' : 'Post update'} onPress={submit} busy={busy} />
    </Card>
  );
}

function UpdateItem({ u, canReview, onReviewed }: { u: DailyUpdateDto; canReview: boolean; onReviewed(): void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const review = async (decision: 'ACCEPT' | 'CLARIFY') => {
    setError('');
    try {
      await http.patch(`/daily-updates/${u.id}/review`, { decision, note: note.trim() || undefined });
      setNote('');
      onReviewed();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const reviewColor = u.review === 'ACCEPTED' ? colors.ok : u.review === 'CLARIFICATION' ? colors.warn : colors.muted;
  return (
    <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontWeight: '600' }}>{fmtDate(u.date, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
        <Pill label={u.review === 'PENDING' ? 'Not reviewed' : u.review === 'ACCEPTED' ? 'Accepted' : 'Clarify'} color={reviewColor} />
      </View>
      <Text>{u.workDone}</Text>
      {u.nextSteps && <Text style={s.muted}>Next: {u.nextSteps}</Text>}
      {u.blockers && <Text style={{ color: colors.warn }}>Blocker: {u.blockers}</Text>}
      <Text style={[s.muted, { fontSize: 12 }]}>
        {TASK_STATUS_LABELS[u.status]}{u.progress !== null ? ` · ${u.progress}%` : ''}{u.hoursSpent !== null ? ` · ${u.hoursSpent} h` : ''}
      </Text>
      {u.reviewNote && <Text style={{ marginTop: 4 }}>Reviewer: {u.reviewNote}</Text>}
      {canReview && u.review === 'PENDING' && (
        <View style={{ marginTop: 8 }}>
          <TextInput value={note} onChangeText={setNote} placeholder="Note (needed to ask for clarification)" placeholderTextColor={colors.muted} style={s.input} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Pressable onPress={() => review('ACCEPT')} style={{ flex: 1, padding: 10, borderRadius: 8, backgroundColor: colors.brand, alignItems: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '600' }}>Accept</Text>
            </Pressable>
            <Pressable onPress={() => review('CLARIFY')} style={{ flex: 1, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}>
              <Text style={{ fontWeight: '600' }}>Ask to clarify</Text>
            </Pressable>
          </View>
          <ErrorText>{error}</ErrorText>
        </View>
      )}
    </View>
  );
}

function Comments({ t, onSaved }: { t: TaskDetailDto; onSaved(t: TaskDetailDto): void }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    if (!body.trim()) return;
    setBusy(true); setError('');
    try {
      onSaved(await http.post<TaskDetailDto>(`/tasks/${t.id}/comments`, { body }));
      setBody('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Comments">
      {!t.comments.length && <Text style={[s.muted, { marginBottom: 8 }]}>No comments yet.</Text>}
      {t.comments.map((c) => (
        <View key={c.id} style={{ paddingVertical: 6 }}>
          <Text style={[s.muted, { fontSize: 12 }]}>{c.author} · {new Date(c.createdAt).toLocaleString()}</Text>
          <Text>{c.body}</Text>
        </View>
      ))}
      <Field label="Add a comment" value={body} onChangeText={setBody} multiline />
      <ErrorText>{error}</ErrorText>
      <Button label="Comment" variant="ghost" onPress={send} busy={busy} />
    </Card>
  );
}
