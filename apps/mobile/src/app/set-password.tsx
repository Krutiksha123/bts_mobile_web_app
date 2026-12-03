import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PasswordForm } from '../components/PasswordForm';
import { Button, Card, s } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function SetPassword() {
  const { logout } = useAuth();
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.h1}>Set a new password</Text>
        <Text style={[s.muted, { marginBottom: 16 }]}>You signed in with a temporary password. Choose your own to continue.</Text>
        <Card>
          <PasswordForm />
        </Card>
        <Button label="Log out" variant="ghost" onPress={logout} />
      </ScrollView>
    </SafeAreaView>
  );
}
