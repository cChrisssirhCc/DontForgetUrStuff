import { useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { InfoRow } from '@/components/InfoRow';
import { Screen } from '@/components/Screen';
import { StatusBadge } from '@/components/StatusBadge';
import { colors, spacing } from '@/constants/theme';
import { haversineDistanceMeters } from '@/domain/location';
import { isDue } from '@/domain/time';
import { useNow } from '@/hooks/useNow';
import { getActiveTask, useReminderStore } from '@/store/useReminderStore';
import {
  formatAlarmPhase,
  formatCountdown,
  formatDateOnly,
  formatDateTimeInZone,
  formatDeviceDateTime,
  formatDistance,
  formatTravelDuration,
} from '@/utils/format';

export default function HomeScreen() {
  const router = useRouter();
  const hydrated = useReminderStore((state) => state.hydrated);
  const tasks = useReminderStore((state) => state.tasks);
  const startupNotice = useReminderStore((state) => state.startupNotice);
  const now = useNow();

  if (!hydrated) {
    return (
      <Screen style={styles.loading}>
        <ActivityIndicator color={colors.primary} size="large" />
        <AppText variant="caption">Loading your reminders…</AppText>
      </Screen>
    );
  }

  const active = getActiveTask(tasks);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <AppText variant="label">Pre-flight check</AppText>
          <AppText variant="title">Ready before you go.</AppText>
          <AppText variant="caption">
            An alarm that starts early enough to check your essentials and keeps ringing until
            you stop it.
          </AppText>
        </View>

        {active ? (
          <Card>
            <View style={styles.taskHeader}>
              <View style={styles.taskHeaderText}>
                <AppText variant="heading">{active.flight.flightNumber}</AppText>
                <AppText variant="caption">
                  {active.flight.departureAirportCode} ·{' '}
                  {formatDateOnly(active.flight.flightDate)}
                </AppText>
              </View>
              <StatusBadge task={active.task} />
            </View>

            <View style={styles.detailGroup}>
              <InfoRow
                label="Departure (airport time)"
                value={`${formatDateTimeInZone(
                  active.task.departureTimeUtc,
                  active.flight.departureTimeZone,
                )} ${active.flight.departureTimeZone}`}
              />
              <InfoRow
                label="Alarm start (your time)"
                value={formatDeviceDateTime(active.task.scheduledStartTimeUtc)}
              />
              <InfoRow
                label="Travel estimate"
                value={formatTravelDuration(active.task.estimatedTravelSeconds)}
              />
            </View>

            {active.task.state === 'scheduled' ? (
              <View style={styles.countdownBox}>
                <AppText variant="label">Alarm starts in</AppText>
                <AppText variant="title">{formatCountdown(active.task.scheduledStartTimeUtc, now)}</AppText>
                {startupNotice && startupNotice.taskId === active.task.id ? (
                  <AppText style={styles.warningText}>{startupNotice.message}</AppText>
                ) : isDue(active.task.scheduledStartTimeUtc, now) ? (
                  <AppText style={styles.warningText}>
                    Starting monitoring. Keep the app open while the location is checked.
                  </AppText>
                ) : (
                  <AppText variant="caption">
                    Keep this app open at the start time in this demo.
                  </AppText>
                )}
              </View>
            ) : active.task.state === 'monitoring' ? (
              <View style={styles.monitoringBox}>
                <AppText variant="label">Monitoring now</AppText>
                <InfoRow
                  label="Alarm stage"
                  value={formatAlarmPhase(active.task.alarmPhase)}
                />
                <InfoRow
                  label="Alarm"
                  value={
                    active.task.alarmPhase === 'initial'
                      ? 'Audible'
                      : active.task.alarmPhase === 'leave'
                        ? 'Vibration only'
                        : 'Stopped'
                  }
                />
                {active.task.baselineLatitude !== undefined &&
                active.task.baselineLongitude !== undefined &&
                active.task.lastLatitude !== undefined &&
                active.task.lastLongitude !== undefined ? (
                  <>
                    <InfoRow
                      label="Distance from start"
                      value={formatDistance(
                        haversineDistanceMeters(
                          {
                            latitude: active.task.baselineLatitude,
                            longitude: active.task.baselineLongitude,
                          },
                          {
                            latitude: active.task.lastLatitude,
                            longitude: active.task.lastLongitude,
                          },
                        ),
                      )}
                    />
                    <InfoRow
                      label="Location accuracy"
                      value={
                        active.task.lastAccuracyMeters !== undefined
                          ? `± ${Math.round(active.task.lastAccuracyMeters)} m`
                          : 'Unknown'
                      }
                    />
                  </>
                ) : (
                  <AppText variant="caption">Waiting for the next location update…</AppText>
                )}
                {active.task.alarmPhase === 'acknowledged' ? (
                  <AppText variant="caption">
                    The initial alarm is stopped. The task is still monitoring; a
                    vibration-only leave alarm starts after you move beyond 100 m.
                  </AppText>
                ) : active.task.alarmPhase === 'leave' ? (
                  <AppText variant="caption">
                    The vibration-only leave alarm is active. Stop it on the alarm screen to
                    finish the task.
                  </AppText>
                ) : (
                  <AppText variant="caption">
                    Stopping the initial alarm keeps the task monitoring. A vibration-only
                    leave alarm starts after you move beyond 100 m.
                  </AppText>
                )}
              </View>
            ) : null}

            <Button
              title="Open task"
              onPress={() => router.push({ pathname: '/task/[id]', params: { id: active.task.id } })}
              style={styles.openButton}
            />
          </Card>
        ) : (
          <Card style={styles.emptyCard}>
            <AppText variant="heading">No active task</AppText>
            <AppText variant="caption">
              Enter a flight and an estimated travel time. The alarm starts three hours before
              departure, minus the travel estimate.
            </AppText>
            <Button
              title="Create task"
              onPress={() => router.push('/flight/create')}
              style={styles.emptyButton}
            />
          </Card>
        )}

        <Button
          title="History"
          variant="secondary"
          onPress={() => router.push('/history')}
        />
        <Button
          title="API settings"
          variant="secondary"
          onPress={() => router.push('/settings/api')}
        />

        <Card style={styles.demoCard}>
          <AppText variant="label">Demo limits</AppText>
          <AppText variant="caption">
            • Flight lookup and route ETA are optional. Add your own AeroDataBox and Mapbox
            keys in API settings; manual entry still works.{'\n'}
            • The app must be open when a task starts. Background start while the app is closed
            is not implemented yet.{'\n'}
            • Stopping the initial alarm keeps the task monitoring. Moving more than 100 m
            starts a vibration-only leave alarm; stopping that alarm ends the task.{'\n'}
            • Use End task to stop monitoring before leaving.{'\n'}
            • Android uses a foreground location service, so a persistent notification appears
            while monitoring is active.
          </AppText>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  hero: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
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
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  countdownBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    backgroundColor: colors.surfaceMuted,
    gap: spacing.xs,
  },
  monitoringBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    backgroundColor: '#FFF6E3',
    gap: spacing.xs,
  },
  warningText: {
    color: colors.warning,
    fontSize: 13,
    lineHeight: 18,
  },
  openButton: {
    marginTop: spacing.lg,
  },
  emptyCard: {
    gap: spacing.md,
  },
  emptyButton: {
    marginTop: spacing.xs,
  },
  demoCard: {
    gap: spacing.sm,
    backgroundColor: '#F8FAFC',
  },
});
