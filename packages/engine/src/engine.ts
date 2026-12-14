import { HZ, median, Ring } from './filters.ts';
import { Projection } from './pca.ts';
import { autocorrelation } from './quality.ts';
import { classify, type Reason, type Status } from './rules.ts';

export type { Reason, Status } from './rules.ts';
export { HZ } from './filters.ts';
export type Mode = 'scalar' | 'sonar' | 'mattress';
export type Settings = { motionMultiplier: number; qualityThreshold: number; peakThreshold: number };
export type EngineState = {
  time: number; status: Status; reason: Reason; rate: number | null; gap: number | null;
  quality: number; sample: number; signal: number; peak: boolean; peakTime: number | null;
};

export const initialState: EngineState = {
  time: 0, status: 'warming', reason: null, rate: null, gap: null,
  quality: 0, sample: 0, signal: 0, peak: false, peakTime: null,
};

export class Engine {
  private readonly settings: Settings;
  private readonly projection: Projection | null;
  private readonly echo = [0, 0];
  private readonly trend = new Ring(10 * HZ);
  private readonly smoothing = new Ring(Math.round(0.7 * HZ));
  private readonly scale = new Ring(20 * HZ);
  private readonly qualityWindow = new Ring(30 * HZ);
  private readonly rawQualityWindow = new Ring(30 * HZ);
  private readonly derivative = new Ring(HZ);
  private readonly motionBaseline = new Ring(60);
  private readonly peakTimes = new Ring(44);
  private readonly trustedTimes = new Ring(44);
  private sampleCount = 0;
  private previousRaw = 0;
  private previous = 0;
  private beforePrevious = 0;
  private motionFloor = 0;
  private movingUntil = -Infinity;
  private recoveryUntil = -Infinity;
  private lastGood = -Infinity;
  private lastTrustedPeak: number | null = null;
  private lastCandidate: number | null = null;
  private armed = true;
  private lowEnergySince: number | null = null;
  private signalPresent = false;
  state = { ...initialState };

  private readonly mode: Mode;

  constructor(mode: Mode = 'scalar', settings: Partial<Settings> = {}) {
    this.mode = mode;
    this.settings = { motionMultiplier: 6, qualityThreshold: 0.35, peakThreshold: 0.4, ...settings };
    this.projection = mode === 'scalar' ? null : new Projection(mode === 'sonar' ? 2 : 3);
  }

  push(sample: number | readonly number[]): EngineState {
    const values = typeof sample === 'number' ? [sample] : sample;
    const dimensions = this.mode === 'scalar' ? 1 : this.mode === 'sonar' ? 2 : 3;
    if (values.length !== dimensions || values.some((value) => !Number.isFinite(value))) {
      throw new RangeError('Invalid sensor sample.');
    }
    const time = this.sampleCount++ / HZ;
    const raw = this.project(values);
    this.updateMotion(raw, time);
    const moving = time < this.movingUntil;
    this.trend.push(raw);
    const detrended = raw - this.trend.mean;
    this.smoothing.push(detrended);
    const signal = this.smoothing.mean;
    this.scale.push(signal);
    // Exclude the movement burst and the short mechanical settling tail from quality.
    this.qualityWindow.push(moving ? 0 : signal);
    this.rawQualityWindow.push(moving ? 0 : detrended);
    const coherent = this.qualityWindow.deviation >= this.rawQualityWindow.deviation * 0.44;
    const quality = this.sampleCount % HZ === 1
      ? coherent ? autocorrelation(this.qualityWindow) : 0
      : this.state.quality;
    const sigma = this.scale.deviation;
    const present = this.updateSignalPresence(time);
    const candidate = this.checkPeak(signal, sigma, time, moving);
    const peakTime = candidate ? time - 1 / HZ : null;
    if (peakTime !== null) this.peakTimes.push(peakTime);
    const previousTrusted = this.lastTrustedPeak;
    const confirmedPeak = peakTime !== null && present && quality > this.settings.qualityThreshold && time >= this.recoveryUntil;
    if (confirmedPeak && peakTime !== null) {
      this.lastTrustedPeak = peakTime;
      this.trustedTimes.push(peakTime);
      this.lastGood = time;
    }
    const gap = this.lastTrustedPeak === null ? null : time - this.lastTrustedPeak;
    const previousGap = previousTrusted === null ? null : time - previousTrusted;
    // A peak arriving at the threshold must still leave the missed-breath transition observable.
    const trustedGap = this.state.status === 'red' ? gap : previousGap;
    const rate = this.rate(time);
    const classified = classify({
      time, moving, inRecovery: time < this.recoveryUntil, quality, qualityThreshold: this.settings.qualityThreshold,
      trustedRecently: time - this.lastGood < 40, gap, trustedGap, rate,
      prior: this.state.status, priorReason: this.state.reason, confirmedPeak, signalPresent: present,
    });
    this.state = { ...classified, time, rate, gap, quality, sample: raw, signal, peak: peakTime !== null, peakTime };
    return this.state;
  }

  private project(values: readonly number[]) {
    if (!this.projection) return values[0];
    if (this.mode !== 'sonar') return this.projection.push(values);
    const alpha = 1 - Math.exp(-1 / (30 * HZ));
    return this.projection.push(values.map((value, i) => {
      this.echo[i] += alpha * (value - this.echo[i]);
      return value - this.echo[i];
    }));
  }

  private updateMotion(raw: number, time: number) {
    this.derivative.push(this.sampleCount === 1 ? 0 : Math.abs(raw - this.previousRaw));
    this.previousRaw = raw;
    const energy = this.derivative.mean;
    if (time >= 5 && this.motionFloor > 1e-10 && energy > this.settings.motionMultiplier * this.motionFloor) {
      this.movingUntil = time + 6;
      this.recoveryUntil = this.movingUntil + 3;
      // A rollover invalidates the prior timing reference. A latched red status remains active.
      this.lastTrustedPeak = null;
      this.lastGood = -Infinity;
    }
    if (this.sampleCount % HZ === 0 && time >= 1 && time >= this.movingUntil && energy > 1e-10) {
      this.motionBaseline.push(energy);
      this.motionFloor = median(Array.from({ length: this.motionBaseline.size }, (_, i) => this.motionBaseline.at(i)));
    }
  }


  private updateSignalPresence(time: number) {
    const energy = this.derivative.mean;
    if (energy > Math.max(1e-10, this.motionFloor * 0.35)) {
      this.signalPresent = true;
      this.lowEnergySince = null;
    } else if (energy < Math.max(1e-10, this.motionFloor * 0.25)) {
      this.lowEnergySince ??= time;
      if (time - this.lowEnergySince >= 1) this.signalPresent = false;
    }
    return this.signalPresent;
  }

  private checkPeak(signal: number, sigma: number, time: number, moving: boolean) {
    const candidate = !moving && this.armed && sigma > 1e-10 &&
      this.previous > this.beforePrevious && this.previous >= signal &&
      this.previous > this.settings.peakThreshold * sigma &&
      (this.lastCandidate === null || time - this.lastCandidate >= 1.5);
    if (candidate) {
      this.armed = false;
      this.lastCandidate = time;
    }
    if (signal < -0.2 * sigma) this.armed = true;
    this.beforePrevious = this.previous;
    this.previous = signal;
    return candidate;
  }

  private rate(time: number) {
    const ring = this.trustedTimes;
    if (time >= 60) {
      if (ring.size < 3) return null;
      const peaks = this.peakTimes;
      let count = 0;
      for (let i = peaks.size - 1; i >= 0 && peaks.at(i) > time - 60; i--) count++;
      return count;
    }
    if (ring.size < 3) return null;
    const intervals: number[] = [];
    for (let i = Math.max(1, ring.size - 5); i < ring.size; i++) intervals.push(ring.at(i) - ring.at(i - 1));
    return 60 / median(intervals);
  }
}
