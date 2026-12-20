import type { ReminderState, ReminderTask } from './types';

const TRANSITIONS: Record<ReminderState, readonly ReminderState[]> = {
  draft: ['scheduled', 'missed', 'failed', 'cancelled'],
  scheduled: ['monitoring', 'cancelled', 'missed', 'failed'],
  monitoring: ['dismissed', 'failed'],
  dismissed: ['completed'],
  // Legacy state from the earlier movement-ends-task demo. It is not entered by new tasks.
  movement_triggered: [],
  completed: [],
  failed: [],
  cancelled: [],
  missed: [],
};

export function canTransition(from: ReminderState, to: ReminderState): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isActiveState(state: ReminderState): boolean {
  return state === 'scheduled' || state === 'monitoring';
}

export function isActiveTask(task: ReminderTask): boolean {
  return isActiveState(task.state);
}

export function isTerminalState(state: ReminderState): boolean {
  return (
    state === 'completed' ||
    state === 'failed' ||
    state === 'cancelled' ||
    state === 'missed'
  );
}

export function canCancel(task: ReminderTask): boolean {
  return task.state === 'scheduled';
}

export function canDismiss(task: ReminderTask): boolean {
  return task.state === 'monitoring';
}
