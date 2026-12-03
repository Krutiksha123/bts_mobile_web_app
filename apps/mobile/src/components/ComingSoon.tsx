import { ScrollView, Text } from 'react-native';
import { Card, s } from './ui';

export function ComingSoon({ title, description, stage }: { title: string; description: string; stage: string }) {
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card title={title}>
        <Text style={{ marginBottom: 8 }}>{description}</Text>
        <Text style={s.muted}>Coming in {stage} of the Phase 1 build.</Text>
      </Card>
    </ScrollView>
  );
}
