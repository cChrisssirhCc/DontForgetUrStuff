import { DateTime } from 'luxon';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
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
import { getFlightApiKey, getMapboxToken } from '@/services/apiCredentials';
import {
  lookupAirportByCode,
  lookupFlightsByNumber,
  type AirportLookupResult,
  type FlightLookupResult,
} from '@/services/flightLookup';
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
import { getRouteEstimate, type RouteEstimate } from '@/services/routeEstimate';
import { useReminderStore } from '@/store/useReminderStore';
import {
  formatCountdown,
  formatDateOnly,
  formatDateTimeInZone,
  formatDeviceDateTime,
  formatDistance,
  formatTravelDuration,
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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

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
  const [flightResults, setFlightResults] = useState<FlightLookupResult[]>([]);
  const [flightLookupError, setFlightLookupError] = useState<string | null>(null);
  const [flightLookupAttempted, setFlightLookupAttempted] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [selectedAirport, setSelectedAirport] = useState<AirportLookupResult | null>(null);
  const [routeEstimate, setRouteEstimate] = useState<RouteEstimate | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [calculatingRoute, setCalculatingRoute] = useState(false);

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
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
    setSelectedAirport(null);
    setRouteEstimate(null);
    setRouteError(null);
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
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
    setError(null);
  };

  const openApiSettings = () => {
    router.push('/settings/api');
  };

  const promptForApiKey = (title: string, message: string) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open API settings', onPress: openApiSettings },
    ]);
  };

  const handleFlightNumberChange = (value: string) => {
    setFlightNumber(value);
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
  };

  const handleFlightDateChange = (value: string) => {
    setFlightDate(value);
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
  };

  const handleAirportCodeChange = (value: string) => {
    setAirportCode(value.toUpperCase());
    setSelectedAirport(null);
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
    setRouteEstimate(null);
    setRouteError(null);
  };

  const handleTravelMinutesChange = (value: string) => {
    setTravelMinutes(value);
    setRouteEstimate(null);
    setRouteError(null);
  };

  const handleLookupFlight = async () => {
    setFlightLookupError(null);
    setFlightResults([]);
    setFlightLookupAttempted(false);

    const lookupNumber = flightNumber.trim();
    const lookupDate = flightDate.trim();
    if (!lookupNumber) {
      setFlightLookupError('Enter a flight number first.');
      return;
    }
    if (!DateTime.fromFormat(lookupDate, 'yyyy-MM-dd').isValid) {
      setFlightLookupError('Use the departure date in YYYY-MM-DD format.');
      return;
    }

    let apiKey: string | null;
    try {
      apiKey = await getFlightApiKey();
    } catch {
      setFlightLookupError('Could not read the flight API key from secure storage.');
      return;
    }
    if (!apiKey) {
      promptForApiKey(
        'Flight API key needed',
        'Add a free AeroDataBox RapidAPI key in API settings to look up flights.',
      );
      return;
    }

    setLookingUp(true);
    try {
      const results = await lookupFlightsByNumber({
        flightNumber: lookupNumber,
        date: lookupDate,
        apiKey,
      });
      setFlightResults(results);
      setFlightLookupAttempted(true);
    } catch (lookupError) {
      setFlightLookupAttempted(true);
      setFlightLookupError(
        lookupError instanceof Error
          ? lookupError.message
          : 'Could not look up the flight. Try again.',
      );
    } finally {
      setLookingUp(false);
    }
  };

  const applyFlightResult = (result: FlightLookupResult) => {
    setFlightNumber(result.flightNumber);
    setFlightDate(result.departureLocalDate);
    setAirportCode(result.departureAirportCode);
    setAirportName(result.departureAirportName);
    setDepartureTime(result.departureLocalTime);
    if (result.departureAirportTimeZone) {
      setTimeZone(result.departureAirportTimeZone);
    }
    setSelectedAirport({
      code: result.departureAirportCode,
      name: result.departureAirportName,
      timeZone: result.departureAirportTimeZone,
      latitude: result.departureAirportLatitude,
      longitude: result.departureAirportLongitude,
    });
    setFlightResults([]);
    setFlightLookupError(null);
    setFlightLookupAttempted(false);
    setRouteEstimate(null);
    setRouteError(null);
    setError(null);
  };

  const handleCalculateRoute = async () => {
    setRouteError(null);
    setRouteEstimate(null);
    setCalculatingRoute(true);

    try {
      let token: string | null;
      try {
        token = await getMapboxToken();
      } catch {
        setRouteError('Could not read the Mapbox token from secure storage.');
        return;
      }
      if (!token) {
        promptForApiKey(
          'Mapbox token needed',
          'Add a Mapbox public token in API settings to calculate distance and ETA.',
        );
        return;
      }

      let airport =
        selectedAirport &&
        selectedAirport.code.toUpperCase() === airportCode.trim().toUpperCase() &&
        selectedAirport.latitude !== undefined &&
        selectedAirport.longitude !== undefined
          ? selectedAirport
          : null;

      if (!airport) {
        const code = airportCode.trim();
        if (!code) {
          setRouteError('Enter a departure airport code or look up a flight first.');
          return;
        }

        let flightKey: string | null;
        try {
          flightKey = await getFlightApiKey();
        } catch {
          setRouteError('Could not read the flight API key from secure storage.');
          return;
        }
        if (!flightKey) {
          promptForApiKey(
            'Flight API key needed',
            'AeroDataBox is used to resolve airport coordinates. Add a key or look up the flight first.',
          );
          return;
        }

        airport = await lookupAirportByCode({ code, apiKey: flightKey });
        setSelectedAirport(airport);
        if (!airportName.trim()) {
          setAirportName(airport.name);
        }
        if (airport.timeZone) {
          setTimeZone(airport.timeZone);
        }
        if (airport.latitude === undefined || airport.longitude === undefined) {
          setRouteError('AeroDataBox did not return coordinates for this airport.');
          return;
        }
      }

      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) {
        const requested = await Location.requestForegroundPermissionsAsync();
        if (!requested.granted) {
          setRouteError(
            'Location permission is required to calculate a route from your current position.',
          );
          return;
        }
      }

      const position = await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
          mayShowUserSettingsDialog: false,
        }),
        20_000,
        'Location fix timed out',
      );

      if (airport.latitude === undefined || airport.longitude === undefined) {
        setRouteError('Airport coordinates are not available.');
        return;
      }

      const estimate = await getRouteEstimate({
        origin: {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        },
        destination: {
          latitude: airport.latitude,
          longitude: airport.longitude,
        },
        token,
      });

      setRouteEstimate(estimate);
      setTravelMinutes(String(Math.max(1, Math.round(estimate.durationSeconds / 60))));
    } catch (routeCalculationError) {
      setRouteError(
        routeCalculationError instanceof Error
          ? routeCalculationError.message
          : 'Could not calculate the route. Try again.',
      );
    } finally {
      setCalculatingRoute(false);
    }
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
          <AppText variant="label">Flight lookup + manual entry</AppText>
          <AppText variant="title">Set up your check</AppText>
          <AppText variant="caption">
            Enter the flight manually, or use your AeroDataBox key to look it up and your
            Mapbox token to calculate the route. Manual entry always remains available.
          </AppText>
          <Button
            title="API settings"
            variant="ghost"
            onPress={() => {
              router.push('/settings/api');
            }}
          />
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
            onChangeText={handleFlightNumberChange}
            placeholder="AC101"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={10}
          />
          <Field
            label="Flight date"
            value={flightDate}
            onChangeText={handleFlightDateChange}
            placeholder="2026-01-15"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Use the departure date in YYYY-MM-DD format."
          />
          <Button
            title="Look up flight"
            variant="secondary"
            loading={lookingUp}
            disabled={lookingUp}
            onPress={() => {
              void handleLookupFlight();
            }}
          />
          <AppText variant="caption">
            Uses your saved AeroDataBox key. Results are suggestions; select the correct
            flight to fill the airport and local departure time.
          </AppText>
          <Field
            label="Departure airport code"
            value={airportCode}
            onChangeText={handleAirportCodeChange}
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

        {flightLookupError ? (
          <Card style={styles.lookupErrorCard}>
            <AppText variant="label">Flight lookup failed</AppText>
            <AppText style={styles.warningText}>{flightLookupError}</AppText>
          </Card>
        ) : null}

        {flightResults.length > 0 ? (
          <Card style={styles.lookupCard}>
            <AppText variant="label">Lookup results</AppText>
            <AppText variant="caption">
              Select a flight to apply its airport, departure time, and time zone.
            </AppText>
            {flightResults.slice(0, 6).map((result, index) => (
              <Pressable
                key={`${result.flightNumber}-${result.departureAirportCode}-${result.departureLocalDate}-${result.departureLocalTime}-${index}`}
                onPress={() => applyFlightResult(result)}
                style={({ pressed }) => [
                  styles.resultRow,
                  pressed && styles.resultRowPressed,
                ]}>
                <AppText style={styles.resultTitle}>
                  {result.flightNumber}
                  {result.airlineName ? ` · ${result.airlineName}` : ''}
                </AppText>
                <AppText variant="caption">
                  {result.departureAirportCode} · {result.departureAirportName}
                </AppText>
                <AppText variant="caption">
                  {formatDateOnly(result.departureLocalDate)} · {result.departureLocalTime}
                  {result.departureAirportTimeZone
                    ? ` · ${result.departureAirportTimeZone}`
                    : ''}
                </AppText>
              </Pressable>
            ))}
          </Card>
        ) : null}

        {flightLookupAttempted && flightResults.length === 0 && !flightLookupError ? (
          <Card style={styles.lookupCard}>
            <AppText variant="caption">
              No passenger flights found for that number and date. Use the local departure
              date at the airport, or enter the details manually.
            </AppText>
          </Card>
        ) : null}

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
            onChangeText={handleTravelMinutesChange}
            placeholder="45"
            keyboardType="number-pad"
            maxLength={4}
            hint="Enter manually, or calculate distance and ETA with your Mapbox token."
          />
          <Button
            title="Calculate route from current location"
            variant="secondary"
            loading={calculatingRoute}
            disabled={calculatingRoute || lookingUp}
            onPress={() => {
              void handleCalculateRoute();
            }}
          />
          <AppText variant="caption">
            Uses your current location and the departure airport. If the airport has not been
            looked up, AeroDataBox resolves its coordinates (one API unit). Only distance and
            ETA are requested; no map is rendered.
          </AppText>
          {routeEstimate ? (
            <>
              <InfoRow
                label="Route distance"
                value={formatDistance(routeEstimate.distanceMeters)}
              />
              <InfoRow
                label="Route ETA"
                value={formatTravelDuration(routeEstimate.durationSeconds)}
              />
              <AppText variant="caption">
                Mapbox driving-traffic estimate; the travel time above was filled from it.
              </AppText>
            </>
          ) : null}
          {routeError ? <AppText style={styles.warningText}>{routeError}</AppText> : null}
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
          disabled={submitting || lookingUp || calculatingRoute}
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
  lookupCard: {
    gap: spacing.sm,
    backgroundColor: '#F0F6FC',
  },
  lookupErrorCard: {
    gap: spacing.xs,
    backgroundColor: '#FFF1F1',
  },
  resultRow: {
    gap: 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.sm,
  },
  resultRowPressed: {
    opacity: 0.72,
  },
  resultTitle: {
    fontSize: 15,
    fontWeight: '700',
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
