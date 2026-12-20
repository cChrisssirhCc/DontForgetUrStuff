import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SecretField } from '@/components/SecretField';
import { colors, spacing } from '@/constants/theme';
import {
  clearFlightApiKey,
  clearMapboxToken,
  getApiCredentials,
  isPublicMapboxToken,
  saveFlightApiKey,
  saveMapboxToken,
} from '@/services/apiCredentials';
import { testFlightApiKey } from '@/services/flightLookup';
import { testMapboxToken } from '@/services/routeEstimate';

const AERODATABOX_SIGNUP_URL = 'https://rapidapi.com/aedbx-aedbx/api/aerodatabox/pricing';
const MAPBOX_SIGNUP_URL = 'https://account.mapbox.com/auth/signup/';

interface TestResult {
  ok: boolean | null;
  message: string;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'The test failed. Try again.';
}

export default function ApiSettingsScreen() {
  const [flightKey, setFlightKey] = useState('');
  const [mapToken, setMapToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [flightError, setFlightError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [flightStatus, setFlightStatus] = useState<string | null>(null);
  const [mapStatus, setMapStatus] = useState<string | null>(null);
  const [savingFlight, setSavingFlight] = useState(false);
  const [savingMap, setSavingMap] = useState(false);

  const [testing, setTesting] = useState(false);
  const [flightTest, setFlightTest] = useState<TestResult | null>(null);
  const [mapTest, setMapTest] = useState<TestResult | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const credentials = await getApiCredentials();
        if (!active) {
          return;
        }
        setFlightKey(credentials.flightApiKey ?? '');
        setMapToken(credentials.mapboxToken ?? '');
      } catch (error) {
        if (active) {
          setLoadError(describeError(error));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleFlightKeyChange = (value: string) => {
    setFlightKey(value);
    setFlightError(null);
    setFlightStatus(null);
    setFlightTest(null);
  };

  const handleMapTokenChange = (value: string) => {
    setMapToken(value);
    setMapError(null);
    setMapStatus(null);
    setMapTest(null);
  };

  const handleSaveFlight = async () => {
    setFlightError(null);
    setFlightStatus(null);
    setSavingFlight(true);
    try {
      await saveFlightApiKey(flightKey);
      setFlightStatus('Saved in encrypted storage on this device.');
    } catch (error) {
      setFlightError(describeError(error));
    } finally {
      setSavingFlight(false);
    }
  };

  const handleSaveMap = async () => {
    setMapError(null);
    setMapStatus(null);
    setSavingMap(true);
    try {
      await saveMapboxToken(mapToken);
      setMapStatus('Saved in encrypted storage on this device.');
    } catch (error) {
      setMapError(describeError(error));
    } finally {
      setSavingMap(false);
    }
  };

  const handleClearFlight = () => {
    Alert.alert(
      'Clear flight API key?',
      'Flight lookup and airport resolution will stop working until you add a key again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setFlightError(null);
              try {
                await clearFlightApiKey();
                setFlightKey('');
                setFlightStatus('Cleared from this device.');
                setFlightTest(null);
              } catch (error) {
                setFlightError(describeError(error));
              }
            })();
          },
        },
      ],
    );
  };

  const handleClearMap = () => {
    Alert.alert(
      'Clear Mapbox token?',
      'Route distance and ETA calculation will stop working until you add a token again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setMapError(null);
              try {
                await clearMapboxToken();
                setMapToken('');
                setMapStatus('Cleared from this device.');
                setMapTest(null);
              } catch (error) {
                setMapError(describeError(error));
              }
            })();
          },
        },
      ],
    );
  };

  const handleTestKeys = async () => {
    setTesting(true);
    setFlightTest(null);
    setMapTest(null);

    const trimmedFlightKey = flightKey.trim();
    const trimmedMapToken = mapToken.trim();

    await Promise.all([
      (async () => {
        if (!trimmedFlightKey) {
          setFlightTest({ ok: null, message: 'Not configured.' });
          return;
        }
        try {
          await testFlightApiKey(trimmedFlightKey);
          setFlightTest({
            ok: true,
            message: 'Flight key works. The test used one AeroDataBox API unit.',
          });
        } catch (error) {
          setFlightTest({ ok: false, message: describeError(error) });
        }
      })(),
      (async () => {
        if (!trimmedMapToken) {
          setMapTest({ ok: null, message: 'Not configured.' });
          return;
        }
        if (!isPublicMapboxToken(trimmedMapToken)) {
          setMapTest({
            ok: false,
            message: 'Use a public Mapbox token starting with "pk.".',
          });
          return;
        }
        try {
          await testMapboxToken(trimmedMapToken);
          setMapTest({
            ok: true,
            message: 'Mapbox token works. The test used one Directions request.',
          });
        } catch (error) {
          setMapTest({ ok: false, message: describeError(error) });
        }
      })(),
    ]);

    setTesting(false);
  };

  if (loading) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator color={colors.primary} size="large" />
        <AppText variant="caption">Loading API settings…</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.intro}>
          <AppText variant="label">Bring your own API keys</AppText>
          <AppText variant="title">API settings</AppText>
          <AppText variant="caption">
            Flight lookup uses AeroDataBox; route distance and ETA use Mapbox. Keys stay on
            this device and are never committed to the project.
          </AppText>
        </View>

        {loadError ? (
          <Card style={styles.errorCard}>
            <AppText variant="label">Could not load keys</AppText>
            <AppText style={styles.error}>{loadError}</AppText>
          </Card>
        ) : null}

        <Card style={styles.card}>
          <AppText variant="heading">Flight lookup</AppText>
          <AppText variant="caption">
            AeroDataBox through RapidAPI. The free Basic plan supports future flights by
            flight number and date. Flight and airport lookups consume API units.
          </AppText>
          <SecretField
            label="AeroDataBox RapidAPI key"
            value={flightKey}
            onChangeText={handleFlightKeyChange}
            placeholder="X-RapidAPI-Key"
            hint="Paste the X-RapidAPI-Key for your AeroDataBox subscription."
            error={flightError}
          />
          <View style={styles.buttonRow}>
            <Button
              title="Save flight key"
              onPress={() => {
                void handleSaveFlight();
              }}
              loading={savingFlight}
              disabled={savingFlight}
              style={styles.flexButton}
            />
            <Button
              title="Clear"
              variant="secondary"
              onPress={handleClearFlight}
              disabled={savingFlight}
              style={styles.flexButton}
            />
          </View>
          {flightStatus ? <AppText variant="caption">{flightStatus}</AppText> : null}
          <Button
            title="Get AeroDataBox free key"
            variant="ghost"
            onPress={() => {
              void Linking.openURL(AERODATABOX_SIGNUP_URL);
            }}
          />
        </Card>

        <Card style={styles.card}>
          <AppText variant="heading">Route ETA</AppText>
          <AppText variant="caption">
            Mapbox Directions. Only distance and ETA are requested; this demo does not render
            a map. Use a public token starting with "pk.".
          </AppText>
          <SecretField
            label="Mapbox public token"
            value={mapToken}
            onChangeText={handleMapTokenChange}
            placeholder="pk.eyJ..."
            hint="Do not paste a secret token starting with sk. into the app."
            error={mapError}
          />
          <View style={styles.buttonRow}>
            <Button
              title="Save Mapbox token"
              onPress={() => {
                void handleSaveMap();
              }}
              loading={savingMap}
              disabled={savingMap}
              style={styles.flexButton}
            />
            <Button
              title="Clear"
              variant="secondary"
              onPress={handleClearMap}
              disabled={savingMap}
              style={styles.flexButton}
            />
          </View>
          {mapStatus ? <AppText variant="caption">{mapStatus}</AppText> : null}
          <Button
            title="Get Mapbox token"
            variant="ghost"
            onPress={() => {
              void Linking.openURL(MAPBOX_SIGNUP_URL);
            }}
          />
        </Card>

        <Card style={styles.card}>
          <AppText variant="heading">Test keys</AppText>
          <AppText variant="caption">
            Tests the current field values. The test uses one AeroDataBox API unit and one
            Mapbox Directions request. Save after a successful test.
          </AppText>
          <Button
            title="Test keys"
            variant="secondary"
            onPress={() => {
              void handleTestKeys();
            }}
            loading={testing}
            disabled={testing || (!flightKey.trim() && !mapToken.trim())}
          />
          {flightTest ? (
            <AppText
              style={[
                styles.testResult,
                flightTest.ok === true
                  ? styles.testOk
                  : flightTest.ok === false
                    ? styles.testError
                    : undefined,
              ]}>
              Flight: {flightTest.message}
            </AppText>
          ) : null}
          {mapTest ? (
            <AppText
              style={[
                styles.testResult,
                mapTest.ok === true
                  ? styles.testOk
                  : mapTest.ok === false
                    ? styles.testError
                    : undefined,
              ]}>
              Map: {mapTest.message}
            </AppText>
          ) : null}
        </Card>

        <Card style={styles.securityCard}>
          <AppText variant="label">Security</AppText>
          <AppText variant="caption">
            Keys are stored with Expo SecureStore (Android Keystore / iOS Keychain) and are
            not logged. The app sends them directly to AeroDataBox and Mapbox. Revoke or
            rotate a key at the provider if a device is lost. Without keys, manual flight and
            travel-time entry still work.
          </AppText>
        </Card>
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
  intro: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  card: {
    gap: spacing.md,
  },
  errorCard: {
    gap: spacing.sm,
    backgroundColor: '#FFF1F1',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
  },
  testResult: {
    fontSize: 13,
    lineHeight: 19,
  },
  testOk: {
    color: colors.success,
  },
  testError: {
    color: colors.danger,
  },
  securityCard: {
    gap: spacing.sm,
    backgroundColor: '#F8FAFC',
  },
});
