import {
  initialAlarmId,
  isLeaveAlarmId,
  leaveAlarmId,
  resolveAlarmStopOutcome,
  taskIdFromAlarmId,
} from '../alarm';

describe('alarm identifiers', () => {
  const taskId = 'task_example_123';

  it('uses the task id for the initial alarm', () => {
    expect(initialAlarmId(taskId)).toBe(taskId);
    expect(isLeaveAlarmId(initialAlarmId(taskId))).toBe(false);
  });

  it('creates a distinct leave alarm id', () => {
    expect(leaveAlarmId(taskId)).toBe(`${taskId}:leave`);
    expect(isLeaveAlarmId(leaveAlarmId(taskId))).toBe(true);
  });

  it('maps both alarm ids back to the task id', () => {
    expect(taskIdFromAlarmId(initialAlarmId(taskId))).toBe(taskId);
    expect(taskIdFromAlarmId(leaveAlarmId(taskId))).toBe(taskId);
  });

  it('treats a plain task id as an initial alarm id', () => {
    expect(taskIdFromAlarmId('task_plain')).toBe('task_plain');
    expect(isLeaveAlarmId('task_plain')).toBe(false);
  });

  it('treats an initial alarm stop as an acknowledgement only in the initial phase', () => {
    expect(resolveAlarmStopOutcome('initial', initialAlarmId(taskId))).toBe(
      'acknowledge',
    );
    expect(resolveAlarmStopOutcome('acknowledged', initialAlarmId(taskId))).toBe('stale');
    expect(resolveAlarmStopOutcome('leave', initialAlarmId(taskId))).toBe('stale');
  });

  it('ends the task only when the leave alarm is stopped in the leave phase', () => {
    expect(resolveAlarmStopOutcome('initial', leaveAlarmId(taskId))).toBe('stale');
    expect(resolveAlarmStopOutcome('acknowledged', leaveAlarmId(taskId))).toBe('stale');
    expect(resolveAlarmStopOutcome('leave', leaveAlarmId(taskId))).toBe('end');
  });
});
