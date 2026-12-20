import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { InfoRow } from '@/components/InfoRow';
import { Screen } from '@/components/Screen';
import { StatusBadge } from '@/components/StatusBadge';
import { colors, spacing } from '@/constants/theme';
import { useReminderStore } from '@/store/useReminderStore';
import {
  formatAlarmPhase,
  formatDateOnly,
  formatDeviceDateTime,
  formatEndReason,
} from '@/utils/format';

export default function HistoryScreen() {
  const router = useRouter();
  const hydrated = useReminderStore((state) => state.hydrated);
  const tasks = useReminderStore((state) => state.tasks);

  if (!hydrated) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator color={colors.primary} size="large" />
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={tasks}
        keyExtractor={({ task }) => task.id}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText variant="label">Saved locally</AppText>
            <AppText variant="title">All tasks</AppText>
            <AppText variant="caption">
              Every task, including ended and missed reminders, stays on this device.
            </AppText>
          </View>
        }
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <AppText variant="heading">No reminders yet</AppText>
            <AppText variant="caption">
              Create a flight reminder to start building your history.
            </AppText>
            <Button
              title="Create task"
              onPress={() => router.push('/flight/create')}
            />
          </Card>
        }
        renderItem={({ item }) => {
          const { task, flight } = item;
          return (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/task/[id]', params: { id: task.id } })
              }
              style={({ pressed }) => [pressed && styles.pressed]}>
              <Card>
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderText}>
                    <AppText variant="heading">{flight.flightNumber}</AppText>
                    <AppText variant="caption">
                      {flight.departureAirportCode} · {formatDateOnly(flight.flightDate)}
                    </AppText>
                  </View>
                  <StatusBadge task={task} />
                </View>

                <View style={styles.rows}>
                  <InfoRow
                    label="Alarm start (your time)"
                    value={formatDeviceDateTime(task.scheduledStartTimeUtc)}
                  />
                  <InfoRow
                    label="Alarm stage"
                    value={formatAlarmPhase(task.alarmPhase)}
                  />
                  <InfoRow
                    label="Alarm"
                    value={
                      task.alarmPhase === 'initial'
                        ? 'Audible'
                        : task.alarmPhase === 'leave'
                          ? 'Vibration only'
                          : 'Stopped'
                    }
                  />
                  <InfoRow
                    label="Outcome"
                    value={
                      task.endReason
                        ? formatEndReason(task.endReason)
                        : task.state === 'scheduled'
                          ? 'Waiting to start'
                          : task.state === 'monitoring'
                            ? 'Monitoring'
                            : '—'
                    }
                  />
                  <InfoRow
                    label="Created"
                    value={formatDeviceDateTime(task.createdAt)}
                  />
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  header: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  separator: {
    height: spacing.lg,
  },
  emptyCard: {
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cardHeaderText: {
    flex: 1,
    gap: 2,
  },
  rows: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  pressed: {
    opacity: 0.72,
  },
});
