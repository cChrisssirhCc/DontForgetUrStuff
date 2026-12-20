import {
  canCancel,
  canDismiss,
  canTransition,
  isActiveState,
  isTerminalState,
} from '../reminder';
import type { ReminderTask } from '../types';

function makeTask(overrides: Partial<ReminderTask> = {}): ReminderTask {
  return {
    id: 'task-1',
    flightId: 'flight-1',
    routeSnapshotId: null,
    state: 'scheduled',
    endReason: null,
    departureTimeUtc: '2026-01-15T20:00:00.000Z',
    estimatedTravelSeconds: 2700,
    scheduledStartTimeUtc: '2026-01-15T16:15:00.000Z',
    movementConfirmationCount: 0,
    alarmMode: 'audible',
    alarmPhase: 'initial',
    createdAt: '2026-01-15T12:00:00.000Z',
    updatedAt: '2026-01-15T12:00:00.000Z',
    ...overrides,
  };
}

describe('reminder state machine', () => {
  it('allows only the documented transitions', () => {
    expect(canTransition('scheduled', 'monitoring')).toBe(true);
    expect(canTransition('scheduled', 'missed')).toBe(true);
    expect(canTransition('scheduled', 'cancelled')).toBe(true);
    expect(canTransition('monitoring', 'dismissed')).toBe(true);
    expect(canTransition('monitoring', 'movement_triggered')).toBe(false);
    expect(canTransition('dismissed', 'completed')).toBe(true);
    expect(canTransition('movement_triggered', 'completed')).toBe(false);
    expect(canTransition('monitoring', 'cancelled')).toBe(false);
    expect(canTransition('completed', 'monitoring')).toBe(false);
  });

  it('identifies active and terminal states', () => {
    expect(isActiveState('scheduled')).toBe(true);
    expect(isActiveState('monitoring')).toBe(true);
    expect(isActiveState('completed')).toBe(false);
    expect(isTerminalState('completed')).toBe(true);
    expect(isTerminalState('failed')).toBe(true);
    expect(isTerminalState('cancelled')).toBe(true);
    expect(isTerminalState('missed')).toBe(true);
    expect(isTerminalState('dismissed')).toBe(false);
  });

  it('allows cancellation only before monitoring and dismissal only while monitoring', () => {
    expect(canCancel(makeTask())).toBe(true);
    expect(canCancel(makeTask({ state: 'monitoring' }))).toBe(false);
    expect(canDismiss(makeTask({ state: 'monitoring' }))).toBe(true);
    expect(canDismiss(makeTask())).toBe(false);
  });
});
