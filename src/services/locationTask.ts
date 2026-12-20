import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';

import { useReminderStore } from '@/store/useReminderStore';

import { LOCATION_TASK_NAME } from './locationMonitor';
import { processLocationFixes } from './taskController';

interface LocationTaskData {
  locations: LocationObject[];
}

if (!TaskManager.isTaskDefined(LOCATION_TASK_NAME)) {
  TaskManager.defineTask<LocationTaskData>(LOCATION_TASK_NAME, async ({ data, error }) => {
    if (error) {
      console.warn('[location-task]', error.message);
      return;
    }

    const locations = data?.locations ?? [];
    if (locations.length === 0) {
      return;
    }

    const fixes = locations.map((location) => ({
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracyMeters: location.coords.accuracy,
      timestamp: location.timestamp,
      mocked: location.mocked,
    }));

    try {
      await processLocationFixes(fixes);
    } catch (processError) {
      console.warn('[location-task] Failed to process locations', processError);
    } finally {
      try {
        await useReminderStore.getState().refresh();
      } catch (refreshError) {
        console.warn('[location-task] Failed to refresh task store', refreshError);
      }
    }
  });
}
