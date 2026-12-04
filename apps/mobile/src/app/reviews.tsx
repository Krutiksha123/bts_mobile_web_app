import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { REVIEW_STATUS_LABELS, type ReviewDto } from '@bts/shared';
import { fmtDate, REVIEW_COLORS } from '../components/format';
import { Pill } from '../components/Pill';
import { Card, ErrorText, s } from '../components/ui';
import { useApi } from '../lib/useApi';



export default function MyReviews() {
  const list = useApi<ReviewDto[]>('/reviews?view=mine');
  useFocusEffect(useCallback(() => { list.reload(); }, [list.reload]));
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} />}>
      <Stack.Screen options={{ title: 'My reviews' }} />
      <ErrorText>{list.error}</ErrorText>
      {list.data && !list.data.length && <Card><Text style={s.muted}>No performance reviews yet.</Text></Card>}
      {list.data?.map((r) => (
        <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push(`/review/${r.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{r.periodLabel}</Text>
            <Pill label={REVIEW_STATUS_LABELS[r.status]} color={REVIEW_COLORS[r.status]} />
          </View>
          <Text style={[s.muted, { fontSize: 12 }]}>{fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)}{r.reviewer ? ` · ${r.reviewer.fullName}` : ''}</Text>
          {r.status === 'SHARED' && <Text style={{ color: REVIEW_COLORS.SHARED, fontSize: 13, marginTop: 6 }}>Ready to read and acknowledge</Text>}
        </Pressable>
      ))}
    </ScrollView>
  );
}
