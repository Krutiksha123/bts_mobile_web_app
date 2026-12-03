import { useState } from 'react';
import { Text } from 'react-native';
import { http } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, ErrorText, Field, s } from './ui';

export function PasswordForm({ onDone }: { onDone?(): void }) {
  const { user, login } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (next !== confirm) return setError('New passwords do not match');
    setBusy(true);
    setError('');
    try {
      await http.post('/auth/change-password', { currentPassword: current, newPassword: next });
      // Changing the password ends every session, so sign in again with the new one.
      await login(user!.email, next);
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry />
      <Text style={[s.muted, { marginTop: -8, marginBottom: 12, fontSize: 12 }]}>At least 8 characters with upper case, lower case and a digit.</Text>
      <Field label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry />
      <ErrorText>{error}</ErrorText>
      <Button label="Save password" onPress={submit} busy={busy} />
    </>
  );
}
