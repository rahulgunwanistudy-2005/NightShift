export class Alarm {
  private timer: ReturnType<typeof setInterval> | undefined;
  private active = new Set<OscillatorNode>();
  private readonly context: AudioContext;

  constructor(context: AudioContext) {
    this.context = context;
  }

  start() {
    if (this.timer !== undefined || this.context.state !== 'running') return;
    const pulse = () => {
      const now = this.context.currentTime;
      for (const [offset, frequency] of [[0, 820], [0.24, 1060]]) {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        const at = now + offset;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.001, at);
        gain.gain.linearRampToValueAtTime(0.45, at + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.19);
        oscillator.connect(gain).connect(this.context.destination);
        this.active.add(oscillator);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); this.active.delete(oscillator); };
        oscillator.start(at);
        oscillator.stop(at + 0.2);
      }
      navigator.vibrate?.([180, 100, 180]);
    };
    pulse();
    this.timer = setInterval(pulse, 1050);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.active.forEach((oscillator) => oscillator.stop());
    this.active.clear();
  }
}
