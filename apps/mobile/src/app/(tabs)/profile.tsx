import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { ROLE_LABELS, type EmployeeDto } from '@bts/shared';
import { Button, Card, ErrorText, Row, s } from '../../components/ui';
import { http } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export default function Profile() {
  const { user, logout } = useAuth();
  const [emp, setEmp] = useState<EmployeeDto | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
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
          <Card title="Onboarding checklist">
            <Text style={s.muted}>Your joining checklist will show here once onboarding is set up.</Text>
          </Card>
        </>
      )}
      <Text style={[s.muted, { fontSize: 12, marginBottom: 8 }]}>To correct your details, contact HR.</Text>
      <Button label="Change password" variant="ghost" onPress={() => router.push('/change-password')} />
      <Button label="Log out" variant="ghost" onPress={logout} />
    </ScrollView>
  );
}
