import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../lib/auth';
import { colors } from '../lib/theme';

const detailHeader = { headerShown: true, headerStyle: { backgroundColor: colors.brandDark }, headerTintColor: '#fff' } as const;

function RootStack() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  const signedIn = !!user && !user.mustChangePassword;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={!!user && user.mustChangePassword}>
        <Stack.Screen name="set-password" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="change-password" options={{ headerShown: true, title: 'Change password', presentation: 'modal' }} />
        <Stack.Screen name="task/[id]" options={{ ...detailHeader, title: 'Task' }} />
        <Stack.Screen name="projects" options={{ ...detailHeader, title: 'My projects' }} />
        <Stack.Screen name="project/[id]" options={{ ...detailHeader, title: 'Project' }} />
        <Stack.Screen name="kpis" options={{ ...detailHeader, title: 'My KPIs' }} />
        <Stack.Screen name="kpi/[id]" options={{ ...detailHeader, title: 'KPI' }} />
        <Stack.Screen name="achievements" options={{ ...detailHeader, title: 'Achievements' }} />
        <Stack.Screen name="reviews" options={{ ...detailHeader, title: 'My reviews' }} />
        <Stack.Screen name="review/[id]" options={{ ...detailHeader, title: 'Review' }} />
        <Stack.Screen name="onboarding" options={{ ...detailHeader, title: 'Joining checklist' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootStack />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
