import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

import { AppText } from './AppText';

interface PermissionRowProps {
  label: string;
  description?: string;
  granted: boolean;
  actionLabel: string;
  optional?: boolean;
  onPress: () => void;
}

export function PermissionRow({
  label,
  description,
  granted,
  actionLabel,
  optional = false,
  onPress,
}: PermissionRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <AppText style={styles.title}>{label}</AppText>
          {optional && !granted ? (
            <AppText variant="caption"> (recommended)</AppText>
          ) : null}
        </View>
        {description ? <AppText variant="caption">{description}</AppText> : null}
      </View>

      {granted ? (
        <AppText style={styles.ready}>Ready</AppText>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <AppText style={styles.actionText}>{actionLabel}</AppText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
  },
  title: {
    fontWeight: '600',
  },
  ready: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '700',
  },
  action: {
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pressed: {
    opacity: 0.7,
  },
  actionText: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '700',
  },
});
