import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { TASK_STATUS_LABELS, type TaskDto } from '@bts/shared';
import { colors } from '../lib/theme';
import { fmtDate, PRIORITY_COLORS, TASK_COLORS } from './format';
import { Pill } from './Pill';
import { s } from './ui';

export function ProgressBar({ value }: { value: number | null }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, height: 6, backgroundColor: '#eef0f4', borderRadius: 999, overflow: 'hidden' }}>
        <View style={{ width: `${value ?? 0}%`, height: '100%', backgroundColor: colors.brand }} />
      </View>
      <Text style={[s.muted, { fontSize: 12, minWidth: 34, textAlign: 'right' }]}>{value === null ? '—' : `${value}%`}</Text>
    </View>
  );
}

export function TaskRow({ t, showOwner }: { t: TaskDto; showOwner?: boolean }) {
  const needsUpdate = !t.updatedToday && (t.status === 'IN_PROGRESS' || t.status === 'BLOCKED');
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/task/${t.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
      <Text style={{ fontWeight: '600', fontSize: 15, marginBottom: 2 }}>{t.title}</Text>
      <Text style={[s.muted, { fontSize: 12, marginBottom: 8 }]}>
        #{t.number}{t.project ? ` · ${t.project.code}` : ''}{showOwner ? ` · ${t.owner.fullName}` : ''}{t.createdBy && !showOwner ? ` · from ${t.createdBy.fullName}` : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <Pill label={TASK_STATUS_LABELS[t.status]} color={TASK_COLORS[t.status]} />
        <Pill label={t.priority[0] + t.priority.slice(1).toLowerCase()} color={PRIORITY_COLORS[t.priority]} />
        {t.overdue && <Pill label="Overdue" color={colors.danger} />}
        {needsUpdate && <Pill label="Update due today" color={colors.warn} />}
      </View>
      <ProgressBar value={t.progress} />
      {t.dueDate && <Text style={[s.muted, { fontSize: 12, marginTop: 6 }, t.overdue && { color: colors.danger }]}>Due {fmtDate(t.dueDate)}</Text>}
    </Pressable>
  );
}

export function Chips<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange(v: T): void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(o.id)}
            style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.brand : colors.border, backgroundColor: on ? colors.brand : '#fff' }}>
            <Text style={{ color: on ? '#fff' : colors.text, fontSize: 13, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
