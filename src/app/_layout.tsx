import '@/services/locationTask';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StartupWakeLock } from '@/components/StartupWakeLock';
import { colors } from '@/constants/theme';
import { useAlarmActions } from '@/hooks/useAlarmActions';
import { useReminderStore } from '@/store/useReminderStore';

export default function RootLayout() {
  const hydrate = useReminderStore((state) => state.hydrate);
  const tick = useReminderStore((state) => state.tick);
  const onAppForeground = useReminderStore((state) => state.onAppForeground);

  useEffect(() => {
    void hydrate().catch((error) => {
      console.warn('[tasks] Hydration failed', error);
    });
  }, [hydrate]);

  useEffect(() => {
    const timer = setInterval(() => {
      void tick().catch((error) => {
        console.warn('[tasks] Tick failed', error);
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [tick]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void onAppForeground().catch((error) => {
          console.warn('[tasks] Foreground check failed', error);
        });
      }
    });

    return () => subscription.remove();
  }, [onAppForeground]);

  useAlarmActions();

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StartupWakeLock />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.navy },
          headerTintColor: colors.white,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}>
        <Stack.Screen name="index" options={{ title: 'DontForgetUrStuff' }} />
        <Stack.Screen name="flight/create" options={{ title: 'New task' }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
        <Stack.Screen name="history" options={{ title: 'History' }} />
        <Stack.Screen name="settings/api" options={{ title: 'API settings' }} />
      </Stack>
    </SafeAreaProvider>
  );
}
