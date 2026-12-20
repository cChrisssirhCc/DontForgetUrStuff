import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

import { useNow } from '@/hooks/useNow';
import { useReminderStore } from '@/store/useReminderStore';

const WAKE_LOCK_TAG = 'dontforgeturstuff-start-window';

export function StartupWakeLock() {
  const tasks = useReminderStore((state) => state.tasks);
  const now = useNow();

  const shouldKeepAwake = tasks.some(({ task }) => {
    if (task.state !== 'scheduled') {
      return false;
    }
    const millisecondsUntilStart = Date.parse(task.scheduledStartTimeUtc) - now.getTime();
    return (
      millisecondsUntilStart <= 10 * 60 * 1000 &&
      millisecondsUntilStart > -20 * 60 * 1000
    );
  });

  useEffect(() => {
    if (!shouldKeepAwake) {
      return;
    }
    void activateKeepAwakeAsync(WAKE_LOCK_TAG);
    return () => {
      void deactivateKeepAwake(WAKE_LOCK_TAG);
    };
  }, [shouldKeepAwake]);

  return null;
}
