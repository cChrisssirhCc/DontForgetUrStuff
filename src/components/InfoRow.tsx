import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';

import { AppText } from './AppText';

interface InfoRowProps {
  label: string;
  value: string;
  emphasize?: boolean;
}

export function InfoRow({ label, value, emphasize = false }: InfoRowProps) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" style={styles.label}>
        {label}
      </AppText>
      <AppText style={[styles.value, emphasize && styles.emphasized]}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  label: {
    flexShrink: 0,
  },
  value: {
    flex: 1,
    textAlign: 'right',
  },
  emphasized: {
    fontWeight: '700',
  },
});
