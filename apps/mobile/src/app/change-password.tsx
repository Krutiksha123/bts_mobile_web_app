import { router } from 'expo-router';
import { ScrollView } from 'react-native';
import { PasswordForm } from '../components/PasswordForm';
import { Card, s } from '../components/ui';

export default function ChangePassword() {
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <PasswordForm onDone={() => router.back()} />
      </Card>
    </ScrollView>
  );
}
