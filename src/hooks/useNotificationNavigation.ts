import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { DISMISS_ACTION_ID } from '@/services/notifications';
import { useReminderStore } from '@/store/useReminderStore';

export function useNotificationNavigation(): void {
  const router = useRouter();
  const hydrated = useReminderStore((state) => state.hydrated);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    const handleResponse = async (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data as { taskId?: unknown };
      const taskId = typeof data?.taskId === 'string' ? data.taskId : null;

      if (!taskId) {
        Notifications.clearLastNotificationResponse();
        return;
      }

      if (response.actionIdentifier === DISMISS_ACTION_ID) {
        try {
          await useReminderStore.getState().dismissTask(taskId);
        } catch (error) {
          console.warn('[notifications] Could not dismiss task from notification', error);
        }
      } else if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        router.push({ pathname: '/task/[id]', params: { id: taskId } });
      }

      Notifications.clearLastNotificationResponse();
    };

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      void handleResponse(lastResponse);
    }

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleResponse(response);
    });

    return () => {
      subscription.remove();
    };
  }, [hydrated, router]);
}
