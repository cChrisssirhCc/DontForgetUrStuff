import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { AlarmAction } from 'react-native-alarm-scheduler';

import { taskIdFromAlarmId } from '@/domain/alarm';
import {
  clearPendingAlarmActions,
  clearPendingAlarmHandoff,
  getPendingAlarmActions,
  getPendingAlarmHandoff,
  subscribeToAlarmActions,
} from '@/services/alarm';
import { useReminderStore } from '@/store/useReminderStore';

export function useAlarmActions(): void {
  const router = useRouter();
  const hydrated = useReminderStore((state) => state.hydrated);
  const handledActionIds = useRef(new Set<string>());

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    let active = true;

    const handleAction = async (action: AlarmAction) => {
      if (!active || handledActionIds.current.has(action.id)) {
        return;
      }
      handledActionIds.current.add(action.id);

      if (action.action === 'nativeStop' || action.action === 'dismiss') {
        try {
          await useReminderStore.getState().handleAlarmStop(action.alarmId);
        } catch (error) {
          console.warn('[alarm] Could not handle alarm stop', error);
        }
        try {
          await clearPendingAlarmActions([action.id]);
        } catch (error) {
          console.warn('[alarm] Could not clear alarm action', error);
        }
        return;
      }

      if (action.action === 'secondaryOpen' && !action.trigger) {
        const taskId = taskIdFromAlarmId(action.alarmId);
        const taskExists = useReminderStore
          .getState()
          .tasks.some(({ task }) => task.id === taskId);
        if (taskExists) {
          router.navigate({
            pathname: '/task/[id]',
            params: { id: taskId },
          });
        }
      }

      try {
        await clearPendingAlarmActions([action.id]);
      } catch (error) {
        console.warn('[alarm] Could not clear alarm action', error);
      }
    };

    const processPending = async () => {
      try {
        const actions = await getPendingAlarmActions();
        for (const action of actions) {
          await handleAction(action);
        }

        const handoff = await getPendingAlarmHandoff();
        if (handoff) {
          await handleAction(handoff);
          const currentHandoff = await getPendingAlarmHandoff();
          if (currentHandoff?.id === handoff.id) {
            await clearPendingAlarmHandoff();
          }
        }
      } catch (error) {
        console.warn('[alarm] Could not process pending alarm actions', error);
      }
    };

    void processPending();

    const actionSubscription = subscribeToAlarmActions((action) => {
      void handleAction(action);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void processPending();
      }
    });

    return () => {
      active = false;
      actionSubscription.remove();
      appStateSubscription.remove();
    };
  }, [hydrated, router]);
}
