import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';

// Simple text glyphs keep the shell dependency-free; swap for an icon set at design stage.
const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  const { user } = useAuth();
  const p = user?.permissions ?? [];
  const approver = ['leave.approve', 'leave.manage', 'attendance.review', 'attendance.manage'].some((x) => p.includes(x as never));
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.brand,
        headerStyle: { backgroundColor: colors.brandDark },
        headerTintColor: '#fff',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="attendance" options={{ title: 'Attendance', tabBarIcon: icon('◷') }} />
      <Tabs.Screen name="leave" options={{ title: 'Leave', tabBarIcon: icon('✈') }} />
      <Tabs.Screen name="approvals" options={{ title: 'Approvals', tabBarIcon: icon('✓'), href: approver ? undefined : null }} />
      <Tabs.Screen name="tasks" options={{ title: 'My Tasks', tabBarIcon: icon('☑') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('☺') }} />
    </Tabs>
  );
}
