import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { weightedKpiScore, type KpiDto } from '@bts/shared';
import { fmtDate, kpiValue } from '../components/format';
import { Pill } from '../components/Pill';
import { Card, ErrorText, s } from '../components/ui';
import { ProgressBar } from '../components/work';
import { colors } from '../lib/theme';
import { useApi } from '../lib/useApi';


export default function MyKpis() {
  const list = useApi<KpiDto[]>('/kpis?view=mine&status=ACTIVE');
  useFocusEffect(useCallback(() => { list.reload(); }, [list.reload]));
  const score = list.data ? weightedKpiScore(list.data) : null;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} />}>
      <Stack.Screen options={{ title: 'My KPIs' }} />
      <ErrorText>{list.error}</ErrorText>
      {list.data && !!list.data.length && (
        <Card>
          <Text style={s.muted}>Weighted score</Text>
          <Text style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>{score === null ? '—' : `${score}%`}</Text>
          <Text style={[s.muted, { fontSize: 12 }]}>Each KPI counts up to 100%, weighted by its weightage.</Text>
        </Card>
      )}
      {list.data && !list.data.length && <Card><Text style={s.muted}>No active KPIs. Your manager assigns them.</Text></Card>}
      {list.data?.map((k) => (
        <Pressable key={k.id} accessibilityRole="button" onPress={() => router.push(`/kpi/${k.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{k.title}</Text>
            <Pill label={`${k.weightage}%`} color={colors.muted} />
          </View>
          <Text style={[s.muted, { fontSize: 12, marginBottom: 8 }]}>
            Target {kpiValue(k.target, k.unit)} · Now {kpiValue(k.actual, k.unit)} · until {fmtDate(k.periodEnd)}
          </Text>
          <ProgressBar value={k.percent === null ? null : Math.min(100, k.percent)} />
        </Pressable>
      ))}
    </ScrollView>
  );
}
