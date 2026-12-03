import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';

const QUICK = [
  { label: 'Check in', to: '/attendance' },
  { label: 'Apply leave', to: '/leave' },
  { label: 'Daily update', to: '/tasks' },
  { label: 'My profile', to: '/profile' },
] as const;

export default function Home() {
  const { user } = useAuth();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.h1}>{greet}, {user!.fullName.split(' ')[0]}</Text>
      <Card title="Today's attendance">
        <Text style={s.muted}>Check-in and check-out arrive in the next release.</Text>
      </Card>
      <Card title="Quick links">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {QUICK.map((q) => (
            <Pressable key={q.label} onPress={() => router.navigate(q.to)} style={{ backgroundColor: '#eef4fd', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8 }}>
              <Text style={{ color: colors.brand, fontWeight: '600' }}>{q.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      <Card title="Pending tasks & reminders">
        <Text style={s.muted}>Your assigned tasks and reminders will show here.</Text>
      </Card>
      <Card title="Announcements">
        <Text style={s.muted}>No announcements yet.</Text>
      </Card>
    </ScrollView>
  );
}
