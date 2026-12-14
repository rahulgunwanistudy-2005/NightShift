export type Status = 'warming' | 'green' | 'moving' | 'amber' | 'red';
export type Reason = 'gap' | 'rate' | null;

export function classify(input: {
  time: number; moving: boolean; inRecovery: boolean; quality: number; qualityThreshold: number;
  trustedRecently: boolean; gap: number | null; trustedGap: number | null;
  rate: number | null; prior: Status; priorReason: Reason; confirmedPeak: boolean; signalPresent: boolean;
}): { status: Status; reason: Reason } {
  if (input.time < 20) return { status: 'warming', reason: null };
  if (input.prior === 'red' && (!input.confirmedPeak || input.moving)) {
    return { status: 'red', reason: input.priorReason };
  }
  if (input.moving) return { status: 'moving', reason: null };
  if (input.trustedRecently && input.trustedGap !== null && input.trustedGap >= 10 && !input.inRecovery) {
    return { status: 'red', reason: 'gap' };
  }
  if (input.time >= 60 && input.rate !== null && input.rate < 8 && input.quality > input.qualityThreshold && !input.inRecovery) {
    return { status: 'red', reason: 'rate' };
  }
  if (!input.signalPresent || input.inRecovery || input.quality <= input.qualityThreshold || input.gap === null || input.gap >= 10) {
    return { status: 'amber', reason: null };
  }
  return { status: 'green', reason: null };
}
