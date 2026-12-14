import type { Status } from '@nightshift/engine';

export const stateLabel: Record<Status, string> = {
  warming: 'Acquiring signal', green: 'Breathing pattern detected', moving: 'Movement detected',
  amber: 'Breathing signal unclear', red: 'Threshold crossed',
};

export const stateDetail: Record<Status, string> = {
  warming: 'Allow 20 seconds to establish a signal.',
  green: 'Keep supervising in person.',
  moving: 'The trace is obscured. Check in person.',
  amber: 'Check in person. Adjust phone placement during a test.',
  red: 'Check in person. If overdose is suspected, call emergency services now.',
};

export const timelineLabel: Record<string, string> = {
  red_enter: 'Threshold crossed', red_exit: 'Threshold cleared', escalated_l2: 'Caretaker alert queued',
  escalated_l3: 'Contact escalation due', monitor_offline: 'Monitor connection lost',
  monitor_back: 'Monitor reconnected', ack: 'Caretaker acknowledged', amber_persistent: 'Signal remained unclear',
  push_result: 'Push provider result',
};
