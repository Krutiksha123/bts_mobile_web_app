import { Text } from 'react-native';

export function Pill({ label, color }: { label: string; color: string }) {
  if (!label) return null;
  return (
    <Text style={{ color, backgroundColor: `${color}1A`, fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', alignSelf: 'flex-start', flexShrink: 0 }}>
      {label}
    </Text>
  );
}
