import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors } from '../lib/theme';

export function Card({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <View style={s.card}>
      {title && <Text style={s.cardTitle}>{title}</Text>}
      {children}
    </View>
  );
}

export function Button({ label, onPress, busy, variant = 'primary' }: { label: string; onPress(): void; busy?: boolean; variant?: 'primary' | 'ghost' }) {
  const ghost = variant === 'ghost';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [s.btn, ghost && s.btnGhost, (pressed || busy) && { opacity: 0.7 }]}
    >
      {busy ? <ActivityIndicator color={ghost ? colors.text : '#fff'} /> : <Text style={[s.btnText, ghost && { color: colors.text }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={s.input} {...props} />
    </View>
  );
}

export function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value || '—'}</Text>
    </View>
  );
}

export function ErrorText({ children }: { children?: string }) {
  return children ? <Text style={s.error}>{children}</Text> : null;
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: colors.border },
  cardTitle: { fontSize: 15, fontWeight: '600', marginBottom: 10, color: colors.text },
  btn: { backgroundColor: colors.brand, paddingVertical: 13, borderRadius: 8, alignItems: 'center', marginTop: 6 },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  label: { color: colors.muted, fontSize: 13, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: '#fff', color: colors.text },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowLabel: { color: colors.muted, fontSize: 14 },
  rowValue: { color: colors.text, fontSize: 14, flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  error: { color: colors.danger, backgroundColor: '#fbe7e7', padding: 10, borderRadius: 8, marginVertical: 8 },
  muted: { color: colors.muted },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16 },
  h1: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 12 },
});
