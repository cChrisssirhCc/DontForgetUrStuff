import * as SecureStore from 'expo-secure-store';

const FLIGHT_API_KEY = 'dontforgeturstuff.api.aerodatabox';
const MAPBOX_TOKEN = 'dontforgeturstuff.api.mapbox';

const STORE_OPTIONS = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export interface ApiCredentials {
  flightApiKey: string | null;
  mapboxToken: string | null;
}

export function isPublicMapboxToken(value: string): boolean {
  return value.trim().startsWith('pk.');
}

export async function getApiCredentials(): Promise<ApiCredentials> {
  const [flightApiKey, mapboxToken] = await Promise.all([
    SecureStore.getItemAsync(FLIGHT_API_KEY),
    SecureStore.getItemAsync(MAPBOX_TOKEN),
  ]);
  return { flightApiKey, mapboxToken };
}

export async function getFlightApiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(FLIGHT_API_KEY);
}

export async function getMapboxToken(): Promise<string | null> {
  return SecureStore.getItemAsync(MAPBOX_TOKEN);
}

export async function saveFlightApiKey(value: string): Promise<void> {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Enter an AeroDataBox RapidAPI key.');
  }
  await SecureStore.setItemAsync(FLIGHT_API_KEY, trimmed, STORE_OPTIONS);
}

export async function saveMapboxToken(value: string): Promise<void> {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Enter a Mapbox public token.');
  }
  if (!isPublicMapboxToken(trimmed)) {
    throw new Error(
      'Use a Mapbox public token starting with "pk.". Do not paste a secret "sk." token into the app.',
    );
  }
  await SecureStore.setItemAsync(MAPBOX_TOKEN, trimmed, STORE_OPTIONS);
}

export async function clearFlightApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(FLIGHT_API_KEY);
}

export async function clearMapboxToken(): Promise<void> {
  await SecureStore.deleteItemAsync(MAPBOX_TOKEN);
}

export async function clearAllApiCredentials(): Promise<void> {
  await Promise.all([clearFlightApiKey(), clearMapboxToken()]);
}
