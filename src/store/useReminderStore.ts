import { create } from 'zustand';

import { getAllTaskDetails } from '@/db/taskRepository';
import { createSyntheticMovementSamples } from '@/domain/location';
import type {
  NewTaskInput,
  ReminderTask,
  StartupNotice,
  TaskWithDetails,
} from '@/domain/types';

import {
  advanceActiveTasks,
  cancelTask as cancelTaskInController,
  createTask as createTaskInController,
  dismissTask as dismissTaskInController,
  getStartupNotice,
  handleAlarmStop as handleAlarmStopInController,
  onAppForeground as onAppForegroundInController,
  processLocationFixes,
  recoverOnColdStart,
} from '@/services/taskController';

interface ReminderStoreState {
  hydrated: boolean;
  tasks: TaskWithDetails[];
  startupNotice: StartupNotice | null;
  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;
  createTask: (input: NewTaskInput) => Promise<ReminderTask>;
  cancelTask: (taskId: string) => Promise<void>;
  dismissTask: (taskId: string) => Promise<void>;
  handleAlarmStop: (alarmId: string) => Promise<void>;
  simulateMovement: (taskId: string) => Promise<void>;
  tick: () => Promise<void>;
  onAppForeground: () => Promise<void>;
}

let hydratePromise: Promise<void> | null = null;
let tickInFlight = false;

export function getActiveTask(tasks: TaskWithDetails[]): TaskWithDetails | undefined {
  return tasks.find(
    ({ task }) => task.state === 'scheduled' || task.state === 'monitoring',
  );
}

function startupNoticeForTasks(tasks: TaskWithDetails[]): StartupNotice | null {
  const active = getActiveTask(tasks);
  return active ? getStartupNotice(active.task.id) : null;
}

function sameStartupNotice(a: StartupNotice | null, b: StartupNotice | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return (
    a.taskId === b.taskId &&
    a.attempt === b.attempt &&
    a.nextRetryAt === b.nextRetryAt &&
    a.message === b.message
  );
}

export const useReminderStore = create<ReminderStoreState>()((set, get) => ({
  hydrated: false,
  tasks: [],
  startupNotice: null,

  hydrate: async () => {
    if (get().hydrated) {
      return;
    }
    if (hydratePromise) {
      return hydratePromise;
    }

    hydratePromise = (async () => {
      await recoverOnColdStart();
      const tasks = await getAllTaskDetails();
      set({
        tasks,
        hydrated: true,
        startupNotice: startupNoticeForTasks(tasks),
      });
    })().finally(() => {
      hydratePromise = null;
    });

    return hydratePromise;
  },

  refresh: async () => {
    const tasks = await getAllTaskDetails();
    set({
      tasks,
      startupNotice: startupNoticeForTasks(tasks),
    });
  },

  createTask: async (input) => {
    const task = await createTaskInController(input);
    await get().refresh();
    return task;
  },

  cancelTask: async (taskId) => {
    await cancelTaskInController(taskId);
    await get().refresh();
  },

  dismissTask: async (taskId) => {
    await dismissTaskInController(taskId);
    await get().refresh();
  },

  handleAlarmStop: async (alarmId) => {
    await handleAlarmStopInController(alarmId);
    await get().refresh();
  },

  simulateMovement: async (taskId) => {
    const details = get().tasks.find(({ task }) => task.id === taskId);
    if (!details || details.task.state !== 'monitoring') {
      throw new Error('The task must be monitoring before simulating movement.');
    }
    if (
      details.task.baselineLatitude === undefined ||
      details.task.baselineLongitude === undefined
    ) {
      throw new Error('The monitoring baseline is not available.');
    }

    const samples = createSyntheticMovementSamples({
      latitude: details.task.baselineLatitude,
      longitude: details.task.baselineLongitude,
    });
    await processLocationFixes(samples);
    await get().refresh();
  },

  tick: async () => {
    const state = get();
    if (!state.hydrated || tickInFlight) {
      return;
    }

    const hasActiveTask = state.tasks.some(
      ({ task }) => task.state === 'scheduled' || task.state === 'monitoring',
    );
    if (!hasActiveTask) {
      if (state.startupNotice) {
        set({ startupNotice: null });
      }
      return;
    }

    tickInFlight = true;
    try {
      const result = await advanceActiveTasks(new Date());
      const currentNotice = get().startupNotice;
      if (result.changed) {
        const tasks = await getAllTaskDetails();
        set({
          tasks,
          startupNotice: result.notice,
        });
      } else if (!sameStartupNotice(currentNotice, result.notice)) {
        set({ startupNotice: result.notice });
      }
    } finally {
      tickInFlight = false;
    }
  },

  onAppForeground: async () => {
    if (!get().hydrated) {
      return;
    }
    await onAppForegroundInController();
    await get().refresh();
  },
}));
