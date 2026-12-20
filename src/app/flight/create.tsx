import { DateTime } from 'luxon';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Field } from '@/components/Field';
import { InfoRow } from '@/components/InfoRow';
import { PermissionRow } from '@/components/PermissionRow';
import { Screen } from '@/components/Screen';
import { colors, radius, spacing } from '@/constants/theme';
import { parseNewTaskInput } from '@/domain/taskInput';
import { isValidTimeZone, isPast } from '@/domain/time';
import type { NewTaskInput } from '@/domain/types';
import { useNow } from '@/hooks/useNow';
import {
  getMissingPermissionsMessage,
  getMonitoringPermissions,
  hasRequiredMonitoringPermissions,
  openAlarmSettings,
  openFullScreenIntentSettings,
  requestLocationPermission,
  requestNotificationPermission,
  type MonitoringPermissions,
} from '@/services/permissions';
import { useReminderStore } from '@/store/useReminderStore';
import {
  formatCountdown,
  formatDateTimeInZone,
  formatDeviceDateTime,
  getDeviceTimeZone,
} from '@/utils/format';

const COMMON_ZONE_OPTIONS = [
  { label: 'Toronto', value: 'America/Toronto' },
  { label: 'New York', value: 'America/New_York' },
  { label: 'Chicago', value: 'America/Chicago' },
  { label: 'Los Angeles', value: 'America/Los_Angeles' },
  { label: 'Vancouver', value: 'America/Vancouver' },
  { label: 'London', value: 'Europe/London' },
  { label: 'Paris', value: 'Europe/Paris' },
  { label: 'Dubai', value: 'Asia/Dubai' },
  { label: 'Mumbai', value: 'Asia/Kolkata' },
  { label: 'Shanghai', value: 'Asia/Shanghai' },
  { label: 'Hong Kong', value: 'Asia/Hong_Kong' },
  { label: 'Tokyo', value: 'Asia/Tokyo' },
  { label: 'Singapore', value: 'Asia/Singapore' },
  { label: 'Sydney', value: 'Australia/Sydney' },
  { label: 'Auckland', value: 'Pacific/Auckland' },
];

export default function CreateReminderScreen() {
  const router = useRouter();
  const createTask = useReminderStore((state) => state.createTask);
  const now = useNow();

  const [flightNumber, setFlightNumber] = useState('');
  const [flightDate, setFlightDate] = useState(() =>
    DateTime.now().plus({ hours: 4 }).toFormat('yyyy-MM-dd'),
  );
  const [airportCode, setAirportCode] = useState('');
  const [airportName, setAirportName] = useState('');
  const [departureTime, setDepartureTime] = useState(() =>
    DateTime.now().plus({ hours: 4 }).toFormat('HH:mm'),
  );
  const [deviceTimeZone] = useState(getDeviceTimeZone);
  const [timeZone, setTimeZone] = useState(deviceTimeZone);
  const [travelMinutes, setTravelMinutes] = useState('45');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [permissions, setPermissions] = useState<MonitoringPermissions | null>(null);

  const refreshPermissions = useCallback(async () => {
    try {
      setPermissions(await getMonitoringPermissions());
    } catch (permissionError) {
      console.warn('[permissions] Could not read permission status', permissionError);
    }
  }, []);

  useEffect(() => {
    void refreshPermissions();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshPermissions();
      }
    });
    return () => subscription.remove();
  }, [refreshPermissions]);

  const input = useMemo<NewTaskInput>(
    () => ({
      flightNumber,
      flightDate,
      departureAirportCode: airportCode,
      departureAirportName: airportName,
      departureTimeLocal: departureTime,
      departureTimeZone: timeZone,
      travelMinutes: Number(travelMinutes),
    }),
    [
      flightNumber,
      flightDate,
      airportCode,
      airportName,
      departureTime,
      timeZone,
      travelMinutes,
    ],
  );

  const preview = useMemo(() => {
    if (!flightNumber.trim() || !airportCode.trim()) {
      return null;
    }
    try {
      return parseNewTaskInput(input);
    } catch {
      return null;
    }
  }, [flightNumber, airportCode, input]);

  const zoneOptions = useMemo(
    () => [
      { label: 'Device', value: deviceTimeZone },
      ...COMMON_ZONE_OPTIONS.filter((option) => option.value !== deviceTimeZone),
    ],
    [deviceTimeZone],
  );

  const setDepartureForStartInOneMinute = (zone: string, minutes: number) => {
    const departure = DateTime.now()
      .setZone(zone)
      .plus({ minutes: 3 * 60 + minutes + 1 });
    setFlightDate(departure.toFormat('yyyy-MM-dd'));
    setDepartureTime(departure.toFormat('HH:mm'));
  };

  const handleUseExample = () => {
    setFlightNumber('AC101');
    setAirportCode('YYZ');
    setAirportName('Toronto Pearson');
    setTimeZone('America/Toronto');
    setTravelMinutes('45');
    setDepartureForStartInOneMinute('America/Toronto', 45);
    setError(null);
  };

  const handleUseDemoTiming = () => {
    const minutes = Number(travelMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
      setError('Enter a travel time between 0 and 1440 minutes before using the demo timing.');
      return;
    }
    if (!isValidTimeZone(timeZone)) {
      setError('Enter a valid departure time zone before using the demo timing.');
      return;
    }
    setDepartureForStartInOneMinute(timeZone, minutes);
    setError(null);
  };

  const handleGrantNotifications = async () => {
    try {
      await requestNotificationPermission();
      await refreshPermissions();
    } catch {
      setError('Could not request notification permission.');
    }
  };

  const handleGrantLocation = async () => {
    try {
      await requestLocationPermission();
      await refreshPermissions();
    } catch {
      setError('Could not request location permission.');
    }
  };

  const handleOpenAlarmSettings = async () => {
    try {
      const opened = await openAlarmSettings();
      if (!opened) {
        setError('Alarm settings are not available on this device.');
      }
      await refreshPermissions();
    } catch {
      setError('Could not open alarm settings.');
    }
  };

  const handleOpenFullScreenSettings = async () => {
    try {
      const opened = await openFullScreenIntentSettings();
      if (!opened) {
        setError('Full-screen alert settings are not available on this device.');
      }
      await refreshPermissions();
    } catch {
      setError('Could not open full-screen alert settings.');
    }
  };

  const handleSubmit = async () => {
    setError(null);

    try {
      parseNewTaskInput(input);
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : 'Check the flight details and try again.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const currentPermissions = await getMonitoringPermissions();
      setPermissions(currentPermissions);
      if (!hasRequiredMonitoringPermissions(currentPermissions)) {
        Alert.alert(
          'Permissions needed',
          `${getMissingPermissionsMessage(currentPermissions) ?? 'Complete the permissions above.'}\n\nUse the Permissions section on this screen, then try again.`,
        );
        return;
      }

      const task = await createTask(input);
      if (task.state === 'missed') {
        Alert.alert(
          'Alarm start time already passed',
          'The task was saved as missed and will not run. Choose a later departure time to create a live task.',
        );
      }
      router.replace({ pathname: '/task/[id]', params: { id: task.id } });
    } catch (submitError) {
      Alert.alert(
        'Could not create task',
        submitError instanceof Error ? submitError.message : 'Unknown error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.intro}>
          <AppText variant="label">Manual flight entry</AppText>
          <AppText variant="title">Set up your check</AppText>
          <AppText variant="caption">
            Flight lookup and route ETA are not connected in this demo. Enter the flight
            details and your travel-time estimate directly.
          </AppText>
        </View>

        <Card style={styles.demoCard}>
          <AppText variant="label">Demo helper</AppText>
          <AppText variant="caption">
            Load an example flight and make the alarm start in about one minute. Keep the
            app open after creating it.
          </AppText>
          <View style={styles.demoButtonRow}>
            <Button title="Load example flight" variant="secondary" onPress={handleUseExample} />
            <Button
              title="Set start in ~1 min"
              variant="ghost"
              onPress={handleUseDemoTiming}
            />
          </View>
        </Card>

        <Card style={styles.formCard}>
          <AppText variant="heading">Flight</AppText>
          <Field
            label="Flight number"
            value={flightNumber}
            onChangeText={setFlightNumber}
            placeholder="AC101"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={10}
          />
          <Field
            label="Flight date"
            value={flightDate}
            onChangeText={setFlightDate}
            placeholder="2026-01-15"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Use the departure date in YYYY-MM-DD format."
          />
          <Field
            label="Departure airport code"
            value={airportCode}
            onChangeText={setAirportCode}
            placeholder="YYZ"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={4}
          />
          <Field
            label="Airport name (optional)"
            value={airportName}
            onChangeText={setAirportName}
            placeholder="Toronto Pearson"
            autoCapitalize="words"
          />
        </Card>

        <Card style={styles.formCard}>
          <AppText variant="heading">Departure time at the airport</AppText>
          <Field
            label="Local departure time"
            value={departureTime}
            onChangeText={setDepartureTime}
            placeholder="15:00"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Use 24-hour HH:mm format in the airport's local time zone."
          />
          <Field
            label="Departure airport time zone"
            value={timeZone}
            onChangeText={setTimeZone}
            placeholder="America/Toronto"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Type an IANA time zone or pick one below. This is the airport's zone, not necessarily your phone's zone."
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.zoneChipRow}>
            {zoneOptions.map((option) => {
              const selected = option.value === timeZone;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setTimeZone(option.value)}
                  style={[styles.zoneChip, selected && styles.zoneChipSelected]}>
                  <AppText
                    variant="caption"
                    style={[styles.zoneChipText, selected && styles.zoneChipTextSelected]}>
                    {option.label}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        </Card>

        <Card style={styles.formCard}>
          <AppText variant="heading">Travel estimate</AppText>
          <Field
            label="Travel time to airport (minutes)"
            value={travelMinutes}
            onChangeText={setTravelMinutes}
            placeholder="45"
            keyboardType="number-pad"
            maxLength={4}
            hint="The route API is not connected in this demo, so enter your own estimate."
          />
        </Card>

        {preview ? (
          <Card style={styles.previewCard}>
            <AppText variant="label">Timing preview</AppText>
            <InfoRow
              label="Departure (airport time)"
              value={`${formatDateTimeInZone(
                preview.departureTimeUtc,
                preview.input.departureTimeZone,
              )} ${preview.input.departureTimeZone}`}
            />
            <InfoRow
              label="Alarm start (your time)"
              value={formatDeviceDateTime(preview.scheduledStartTimeUtc)}
            />
            {deviceTimeZone !== preview.input.departureTimeZone ? (
              <InfoRow
                label="Alarm start (airport time)"
                value={formatDateTimeInZone(
                  preview.scheduledStartTimeUtc,
                  preview.input.departureTimeZone,
                )}
              />
            ) : null}
            {isPast(preview.scheduledStartTimeUtc, now) ? (
              <AppText style={styles.warningText}>
                This start time has already passed. Creating the task will save it as
                missed.
              </AppText>
            ) : (
              <AppText variant="caption">
                Starts in {formatCountdown(preview.scheduledStartTimeUtc, now)}
              </AppText>
            )}
          </Card>
        ) : (
          <Card style={styles.previewCard}>
            <AppText variant="label">Timing preview</AppText>
            <AppText variant="caption">
              Enter a valid flight number, date, airport code, local departure time, time
              zone, and travel estimate to calculate the alarm start.
            </AppText>
          </Card>
        )}

        <Card style={styles.permissionCard}>
          <AppText variant="label">Permissions</AppText>
          <AppText variant="caption">
            A full alarm needs Notifications, Location, and Alarms &amp; reminders.
            Full-screen alerts let it take over a locked screen.
          </AppText>
          {permissions ? (
            <>
              <PermissionRow
                label="Notifications"
                description="Used for the alarm and the ongoing location notification."
                granted={permissions.notifications}
                actionLabel="Grant"
                onPress={() => {
                  void handleGrantNotifications();
                }}
              />
              <PermissionRow
                label="Location"
                description="Used only while a task is active."
                granted={permissions.foregroundLocation}
                actionLabel="Grant"
                onPress={() => {
                  void handleGrantLocation();
                }}
              />
              {permissions.backgroundRequired ? (
                <PermissionRow
                  label="Background location"
                  description="Required on iOS while a task is active."
                  granted={permissions.backgroundLocation}
                  actionLabel="Grant"
                  onPress={() => {
                    void handleGrantLocation();
                  }}
                />
              ) : null}
              <PermissionRow
                label="Alarms & reminders"
                description="Allows the alarm to ring at the scheduled time."
                granted={permissions.exactAlarm}
                actionLabel="Open settings"
                onPress={() => {
                  void handleOpenAlarmSettings();
                }}
              />
              <PermissionRow
                label="Full-screen alerts"
                description="Lets the alarm take over a locked screen."
                optional
                granted={permissions.fullScreenIntent}
                actionLabel="Open settings"
                onPress={() => {
                  void handleOpenFullScreenSettings();
                }}
              />
              {!permissions.fullScreenIntent ? (
                <AppText variant="caption">
                  Without full-screen alerts, the alarm still rings but may not take over a
                  locked screen.
                </AppText>
              ) : null}
            </>
          ) : (
            <AppText variant="caption">Checking permissions…</AppText>
          )}
        </Card>

        {error ? <AppText style={styles.error}>{error}</AppText> : null}

        <Button
          title="Create task"
          onPress={() => {
            void handleSubmit();
          }}
          loading={submitting}
          disabled={submitting}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  intro: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  demoCard: {
    gap: spacing.md,
    backgroundColor: '#FFF8E8',
  },
  demoButtonRow: {
    gap: spacing.sm,
  },
  formCard: {
    gap: spacing.md,
  },
  zoneChipRow: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  zoneChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  zoneChipSelected: {
    borderColor: colors.primary,
    backgroundColor: '#FFF1D6',
  },
  zoneChipText: {
    fontSize: 12,
  },
  zoneChipTextSelected: {
    color: colors.navy,
    fontWeight: '700',
  },
  previewCard: {
    gap: spacing.sm,
    backgroundColor: '#F0F6FC',
  },
  warningText: {
    color: colors.warning,
    fontSize: 13,
    lineHeight: 18,
  },
  permissionCard: {
    gap: spacing.sm,
    backgroundColor: '#F8FAFC',
  },
  error: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
});
