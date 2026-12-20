import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { InfoRow } from '@/components/InfoRow';
import { Screen } from '@/components/Screen';
import { StatusBadge } from '@/components/StatusBadge';
import { colors, spacing } from '@/constants/theme';
import {
  haversineDistanceMeters,
  MAX_VALID_ACCURACY_METERS,
  MOVEMENT_CONFIRMATIONS_REQUIRED,
} from '@/domain/location';
import { isDue } from '@/domain/time';
import { useNow } from '@/hooks/useNow';
import { useReminderStore } from '@/store/useReminderStore';
import {
  formatCountdown,
  formatAlarmPhase,
  formatDateOnly,
  formatDateTimeInZone,
  formatDeviceDateTime,
  formatDistance,
  formatEndReason,
  formatTravelDuration,
  getDeviceTimeZone,
} from '@/utils/format';

export default function TaskScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const taskId = Array.isArray(params.id) ? params.id[0] : params.id;

  const hydrated = useReminderStore((state) => state.hydrated);
  const tasks = useReminderStore((state) => state.tasks);
  const startupNotice = useReminderStore((state) => state.startupNotice);
  const cancelTask = useReminderStore((state) => state.cancelTask);
  const dismissTask = useReminderStore((state) => state.dismissTask);
  const handleAlarmStop = useReminderStore((state) => state.handleAlarmStop);
  const simulateMovement = useReminderStore((state) => state.simulateMovement);
  const [busy, setBusy] = useState(false);
  const now = useNow();
  const details = taskId ? tasks.find(({ task }) => task.id === taskId) : undefined;

  const leaveScreen = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (!hydrated) {
    return (
      <Screen style={styles.centered}>
        <Stack.Screen options={{ title: 'Task' }} />
        <ActivityIndicator color={colors.primary} size="large" />
      </Screen>
    );
  }

  if (!details) {
    return (
      <Screen style={styles.centered}>
        <Stack.Screen options={{ title: 'Task not found' }} />
        <AppText variant="heading">Task not found</AppText>
        <AppText variant="caption">
          This task may have been removed or the link is out of date.
        </AppText>
        <Button title="Done" onPress={() => leaveScreen()} />
      </Screen>
    );
  }

  const { task, flight } = details;
  const deviceTimeZone = getDeviceTimeZone();

  const runAction = async (action: () => Promise<void>, failureTitle: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        failureTitle,
        error instanceof Error ? error.message : 'Something went wrong. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = () => {
    Alert.alert(
      'Cancel this task?',
      'It will not start and no alarm will sound.',
      [
        { text: 'Keep task', style: 'cancel' },
        {
          text: 'Cancel task',
          style: 'destructive',
          onPress: () => {
            void runAction(() => cancelTask(task.id), 'Could not cancel task');
          },
        },
      ],
    );
  };

  const confirmEndTask = () => {
    Alert.alert(
      'End this task?',
      'This stops any active alarm, ends the task, and stops location monitoring.',
      [
        { text: 'Keep task', style: 'cancel' },
        {
          text: 'End task',
          style: 'destructive',
          onPress: () => {
            void runAction(() => dismissTask(task.id), 'Could not end the task');
          },
        },
      ],
    );
  };

  const stopInitialAlarm = () => {
    void runAction(() => handleAlarmStop(task.id), 'Could not stop the alarm');
  };

  const distanceMeters =
    task.baselineLatitude !== undefined &&
    task.baselineLongitude !== undefined &&
    task.lastLatitude !== undefined &&
    task.lastLongitude !== undefined
      ? haversineDistanceMeters(
          {
            latitude: task.baselineLatitude,
            longitude: task.baselineLongitude,
          },
          {
            latitude: task.lastLatitude,
            longitude: task.lastLongitude,
          },
        )
      : undefined;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: flight.flightNumber }} />

        <Card>
          <View style={styles.taskHeader}>
            <View style={styles.taskHeaderText}>
              <AppText variant="title">{flight.flightNumber}</AppText>
              <AppText variant="caption">
                {flight.departureAirportCode} · {formatDateOnly(flight.flightDate)}
              </AppText>
              {flight.departureAirportName ? (
                <AppText variant="caption">{flight.departureAirportName}</AppText>
              ) : null}
            </View>
            <StatusBadge task={task} />
          </View>

          <View style={styles.detailGroup}>
            <InfoRow
              label="Departure (airport time)"
              value={`${formatDateTimeInZone(
                task.departureTimeUtc,
                flight.departureTimeZone,
              )} ${flight.departureTimeZone}`}
            />
            <InfoRow
              label="Alarm start (your time)"
              value={formatDeviceDateTime(task.scheduledStartTimeUtc)}
            />
            {deviceTimeZone !== flight.departureTimeZone ? (
              <InfoRow
                label="Alarm start (airport time)"
                value={formatDateTimeInZone(
                  task.scheduledStartTimeUtc,
                  flight.departureTimeZone,
                )}
              />
            ) : null}
            <InfoRow
              label="Travel estimate"
              value={formatTravelDuration(task.estimatedTravelSeconds)}
            />
          </View>
        </Card>

        {task.state === 'scheduled' ? (
          <Card style={styles.countdownCard}>
            <AppText variant="label">Waiting to start</AppText>
            {startupNotice && startupNotice.taskId === task.id ? (
              <>
                <AppText variant="heading">Location not ready</AppText>
                <AppText style={styles.warningText}>{startupNotice.message}</AppText>
                {startupNotice.nextRetryAt ? (
                  <AppText variant="caption">
                    Next attempt in {formatCountdown(startupNotice.nextRetryAt, now)}.
                  </AppText>
                ) : null}
              </>
            ) : (
              <>
                <AppText variant="label">Alarm starts in</AppText>
                <AppText variant="title">
                  {formatCountdown(task.scheduledStartTimeUtc, now)}
                </AppText>
                <AppText variant="caption">
                  {isDue(task.scheduledStartTimeUtc, now)
                    ? 'Starting monitoring. Keep the app open while the location is checked.'
                    : 'Keep the app open at the start time in this demo. Starting a task while the app is closed is not implemented yet.'}
                </AppText>
              </>
            )}
          </Card>
        ) : null}

        {task.state === 'monitoring' ? (
          <Card style={styles.monitoringCard}>
            <AppText variant="label">Monitoring</AppText>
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
              label="Monitoring since"
              value={
                task.baselineCapturedAt
                  ? formatDeviceDateTime(task.baselineCapturedAt)
                  : '—'
              }
            />
            <InfoRow
              label="Distance from start"
              value={formatDistance(distanceMeters)}
            />
            <InfoRow
              label="Location accuracy"
              value={
                task.lastAccuracyMeters !== undefined
                  ? `± ${Math.round(task.lastAccuracyMeters)} m`
                  : 'Unknown'
              }
            />
            <InfoRow
              label="Movement confirmations"
              value={`${task.movementConfirmationCount} / ${MOVEMENT_CONFIRMATIONS_REQUIRED}`}
            />
            {task.lastAccuracyMeters !== undefined &&
            task.lastAccuracyMeters > MAX_VALID_ACCURACY_METERS ? (
              <AppText style={styles.warningText}>
                The latest location is too imprecise for the 100 m rule. Waiting for a better
                fix.
              </AppText>
            ) : null}
            <AppText variant="caption">
              Three consecutive accurate fixes beyond 100 m start the vibration-only leave
              alarm. Stopping the initial alarm keeps the task monitoring; stopping the
              leave alarm ends the task.
            </AppText>
          </Card>
        ) : null}

        {task.state === 'scheduled' || task.state === 'monitoring' ? (
          <View style={styles.actions}>
            {task.state === 'scheduled' ? (
              <Button
                title="Cancel task"
                variant="secondary"
                disabled={busy}
                onPress={confirmCancel}
              />
            ) : null}

            {task.state === 'monitoring' ? (
              <>
                {task.alarmPhase === 'initial' ? (
                  <Button
                    title="Stop alarm (keep monitoring)"
                    variant="secondary"
                    disabled={busy}
                    onPress={stopInitialAlarm}
                  />
                ) : null}
                <Button
                  title="End task"
                  variant="danger"
                  disabled={busy}
                  onPress={confirmEndTask}
                />
                <Button
                  title="Demo: simulate leaving the area"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    void runAction(
                      () => simulateMovement(task.id),
                      'Could not simulate movement',
                    );
                  }}
                />
                <AppText variant="caption">
                  The demo button sends three synthetic accurate locations about 111 m from
                  the starting point. It starts the vibration-only leave alarm, or switches
                  the still-active initial alarm to vibration-only, using the same movement
                  rule as real GPS updates.
                </AppText>
              </>
            ) : null}
          </View>
        ) : null}

        {task.state === 'dismissed' || task.state === 'movement_triggered' ? (
          <Card style={styles.terminalCard}>
            <AppText variant="label">Finishing</AppText>
            <AppText variant="caption">
              Cleaning up the alarm and location monitoring…
            </AppText>
          </Card>
        ) : null}

        {['completed', 'failed', 'cancelled', 'missed'].includes(task.state) ? (
          <Card style={styles.terminalCard}>
            <AppText variant="label">Ended</AppText>
            <AppText variant="heading">{formatEndReason(task.endReason)}</AppText>
            <InfoRow
              label="Ended at"
              value={formatDeviceDateTime(task.completedAt ?? task.updatedAt)}
            />
            <InfoRow label="Alarm stage" value={formatAlarmPhase(task.alarmPhase)} />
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
            {task.state === 'failed' ? (
              <AppText variant="caption">
                Check alarm, notification, and location permissions, then create a new task.
              </AppText>
            ) : null}
          </Card>
        ) : null}

        {task.state !== 'scheduled' && task.state !== 'monitoring' ? (
          <Button title="Close" onPress={leaveScreen} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  taskHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  taskHeaderText: {
    flex: 1,
    gap: 2,
  },
  detailGroup: {
    marginTop: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  countdownCard: {
    gap: spacing.sm,
    backgroundColor: '#F0F6FC',
  },
  monitoringCard: {
    gap: spacing.sm,
    backgroundColor: '#FFF6E3',
  },
  warningText: {
    color: colors.warning,
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    gap: spacing.md,
  },
  terminalCard: {
    gap: spacing.sm,
  },
});
