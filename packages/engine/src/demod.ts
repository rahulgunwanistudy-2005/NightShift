export class Demodulator {
  private phase = 0;
  private intervalPhase = 0;
  private iSum = 0;
  private qSum = 0;
  private count = 0;
  private readonly step: number;

  private readonly rate: number;

  constructor(rate: number, frequency: number) {
    this.rate = rate;
    if (frequency <= 0 || frequency >= rate / 2) throw new RangeError('Carrier must be below Nyquist.');
    this.step = 2 * Math.PI * frequency / rate;
  }

  push(input: number, onFrame: (i: number, q: number) => void) {
    const tone = Math.sin(this.phase);
    this.iSum += input * tone;
    this.qSum += input * Math.cos(this.phase);
    this.phase += this.step;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    this.count++;
    this.intervalPhase += 20;
    if (this.intervalPhase >= this.rate) {
      onFrame(this.iSum / this.count, this.qSum / this.count);
      this.intervalPhase -= this.rate;
      this.iSum = this.qSum = this.count = 0;
    }
    return tone;
  }
}
