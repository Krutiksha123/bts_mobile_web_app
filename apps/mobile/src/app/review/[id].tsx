import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { RATING_LABELS, REVIEW_STATUS_LABELS, type ReviewDto } from '@bts/shared';
import { fmtDate, kpiValue, REVIEW_COLORS } from '../../components/format';
import { Pill } from '../../components/Pill';
import { Button, Card, ErrorText, Field, Row, s } from '../../components/ui';
import { http } from '../../lib/api';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const review = useApi<ReviewDto>(id ? `/reviews/${id}` : null);
  const r = review.data;
  const m = r?.measured;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'Review' }} />
      <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={review.loading} onRefresh={review.reload} />}>
        <ErrorText>{review.error}</ErrorText>
        {r && (
          <>
            <Text style={s.h1}>{r.periodLabel} review</Text>
            <View style={{ marginBottom: 12 }}><Pill label={REVIEW_STATUS_LABELS[r.status]} color={REVIEW_COLORS[r.status]} /></View>
            <Card>
              <Row label="Period" value={`${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)}`} />
              <Row label="Reviewer" value={r.reviewer?.fullName} />
              {!!r.dueDate && <Row label="Due" value={fmtDate(r.dueDate)} />}
            </Card>
            {m && (
              <Card title="Measured from records">
                <Row label="Weighted KPI score" value={m.kpiScore === null ? null : `${m.kpiScore}%`} />
                <Row label="Tasks completed" value={`${m.tasks.completed} (${m.tasks.completedOnTime} on time)`} />
                <Row label="Open overdue tasks" value={String(m.tasks.overdueOpen)} />
                <Row label="Daily updates" value={`${m.tasks.updatesPosted} · ${m.tasks.hoursLogged} h`} />
                {m.kpis.map((k) => <Row key={k.id} label={k.title} value={`${kpiValue(k.actual, k.unit)} of ${kpiValue(k.target, k.unit)}`} />)}
                {!!m.achievements.length && <Text style={{ marginTop: 8 }}>Achievements: {m.achievements.map((a) => a.title).join(', ')}</Text>}
              </Card>
            )}
            {r.status === 'DRAFT' ? (
              <Card title="Manager's assessment"><Text style={s.muted}>Your manager is still writing this review. You'll be notified when it's shared.</Text></Card>
            ) : (
              <Card title="Manager's assessment">
                {r.rating && <Row label="Rating" value={`${r.rating} / 5 · ${RATING_LABELS[r.rating]}`} />}
                <Section title="Strengths" text={r.strengths} />
                <Section title="Areas to improve" text={r.improvements} />
                <Section title="Feedback" text={r.feedback} />
              </Card>
            )}
            {r.isMine && r.status === 'DRAFT' ? <SelfAssessment r={r} onSaved={review.setData} /> : (
              <Card title="Self-assessment"><Text style={r.selfAssessment ? undefined : s.muted}>{r.selfAssessment || 'None added.'}</Text></Card>
            )}
            {r.isMine && r.status === 'SHARED' && <Acknowledge r={r} onSaved={review.setData} />}
            {!!r.acknowledgedAt && (
              <Card title="Acknowledgement">
                <Text style={s.muted}>Acknowledged {new Date(r.acknowledgedAt).toLocaleString()}</Text>
                {!!r.employeeNote && <Text style={{ marginTop: 6 }}>{r.employeeNote}</Text>}
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Section({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={{ fontWeight: '600', marginBottom: 2 }}>{title}</Text>
      <Text style={{ color: colors.text }}>{text}</Text>
    </View>
  );
}

function useSubmit(fn: () => Promise<ReviewDto>, onSaved: (r: ReviewDto) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const run = async () => {
    setBusy(true); setError(''); setDone(false);
    try { onSaved(await fn()); setDone(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return { busy, error, done, run, setError };
}

function SelfAssessment({ r, onSaved }: { r: ReviewDto; onSaved(r: ReviewDto): void }) {
  const [text, setText] = useState(r.selfAssessment ?? '');
  const save = useSubmit(() => http.post<ReviewDto>(`/reviews/${r.id}/self-assessment`, { selfAssessment: text }), onSaved);
  return (
    <Card title="My self-assessment">
      <Field label="What went well, what was hard, what you'd like to work on" value={text} onChangeText={setText} multiline style={[s.input, { minHeight: 110, textAlignVertical: 'top' }]} />
      <ErrorText>{save.error}</ErrorText>
      {save.done && <Text style={{ color: colors.ok, marginBottom: 6 }}>Saved.</Text>}
      <Button label="Save" busy={save.busy} onPress={() => (text.trim().length < 3 ? save.setError('Write at least a few words.') : save.run())} />
    </Card>
  );
}

function Acknowledge({ r, onSaved }: { r: ReviewDto; onSaved(r: ReviewDto): void }) {
  const [note, setNote] = useState('');
  const ack = useSubmit(() => http.post<ReviewDto>(`/reviews/${r.id}/acknowledge`, { note: note || undefined }), onSaved);
  return (
    <Card title="Acknowledge this review">
      <Text style={[s.muted, { marginBottom: 8 }]}>Acknowledging means you have read it. You can add a response.</Text>
      <Field label="Response (optional)" value={note} onChangeText={setNote} multiline />
      <ErrorText>{ack.error}</ErrorText>
      <Button label="Acknowledge" busy={ack.busy} onPress={ack.run} />
    </Card>
  );
}
