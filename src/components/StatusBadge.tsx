import { StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import type { ReminderTask } from '@/domain/types';
import { getStatusLabel, getStatusTone, type StatusTone } from '@/utils/format';

import { AppText } from './AppText';

const TONES: Record<StatusTone, { background: string; foreground: string }> = {
  info: { background: '#E4EEFF', foreground: '#1D4ED8' },
  success: { background: '#E3F5EC', foreground: '#166534' },
  warning: { background: '#FFF1D6', foreground: '#92400E' },
  danger: { background: '#FDE7E7', foreground: '#991B1B' },
  neutral: { background: '#EDF2F7', foreground: '#475569' },
};

interface StatusBadgeProps {
  task: ReminderTask;
}

export function StatusBadge({ task }: StatusBadgeProps) {
  const tone = TONES[getStatusTone(task)];
  return (
    <View style={[styles.badge, { backgroundColor: tone.background }]}>
      <AppText
        variant="caption"
        style={[styles.text, { color: tone.foreground }]}>
        {getStatusLabel(task)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  text: {
    fontWeight: '800',
  },
});
