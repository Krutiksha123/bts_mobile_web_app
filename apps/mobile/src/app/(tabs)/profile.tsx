import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text } from 'react-native';
import { ROLE_LABELS, type EmployeeDto, type OnboardingDto } from '@bts/shared';
import { Button, Card, ErrorText, Row, s } from '../../components/ui';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ProgressBar } from '../../components/work';
import { colors } from '../../lib/theme';
import { useApi } from '../../lib/useApi';

export default function Profile() {
  const { user, logout } = useAuth();
  const [emp, setEmp] = useState<EmployeeDto | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const onboarding = useApi<OnboardingDto>(user?.employeeId ? '/onboarding/me' : null);

  const load = useCallback(async () => {
    if (!user?.employeeId) return;
    setLoading(true);
    try {
      setEmp(await http.get<EmployeeDto>('/employees/me'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [user?.employeeId]);

  useEffect(() => {
    load();
  }, [load]);
  const refresh = () => { load(); onboarding.reload(); };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
      <Text style={s.h1}>{user!.fullName}</Text>
      <ErrorText>{error}</ErrorText>
      {emp && (
        <>
          <Card title="Employment">
            <Row label="Employee ID" value={emp.employeeCode} />
            <Row label="Department" value={emp.department?.name} />
            <Row label="Designation" value={emp.designation?.title} />
            <Row label="Reports to" value={emp.reportingManager?.fullName} />
            <Row label="Date of joining" value={emp.dateOfJoining} />
            <Row label="Work mode" value={emp.workMode} />
            <Row label="Role" value={emp.roles.map((r) => ROLE_LABELS[r]).join(', ')} />
          </Card>
          <Card title="Contact">
            <Row label="Work email" value={emp.workEmail} />
            <Row label="Phone" value={emp.phone} />
          </Card>
          <Card title="Joining checklist">
            {onboarding.data ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding')}>
                <Text style={{ marginBottom: 6 }}>{onboarding.data.completedAt ? 'Complete' : `${onboarding.data.done} of ${onboarding.data.total} done${onboarding.data.overdue ? ` · ${onboarding.data.overdue} overdue` : ''}`}</Text>
                <ProgressBar value={onboarding.data.percent} />
                <Text style={{ color: colors.brand, fontWeight: '600', marginTop: 8 }}>Open checklist ›</Text>
              </Pressable>
            ) : (
              <Text style={s.muted}>You have no joining checklist.</Text>
            )}
          </Card>
          <Pressable accessibilityRole="button" onPress={() => router.push('/reviews')} style={[s.card, { backgroundColor: '#eef4fd', borderColor: '#cfe0fa' }]}>
            <Text style={{ fontWeight: '600', color: colors.brand }}>My performance reviews ›</Text>
          </Pressable>
        </>
      )}
      <Text style={[s.muted, { fontSize: 12, marginBottom: 8 }]}>To correct your details, contact HR.</Text>
      <Button label="Change password" variant="ghost" onPress={() => router.push('/change-password')} />
      <Button label="Log out" variant="ghost" onPress={logout} />
    </ScrollView>
  );
}
