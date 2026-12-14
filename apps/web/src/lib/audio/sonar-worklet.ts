import { Demodulator } from '@nightshift/engine/demod';

declare const sampleRate: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class SonarProcessor extends AudioWorkletProcessor {
  private readonly demodulator: Demodulator;
  private readonly emit = (i: number, q: number) => this.port.postMessage([i, q]);

  constructor(options?: { processorOptions?: { frequency?: number } }) {
    super(options);
    this.demodulator = new Demodulator(sampleRate, options?.processorOptions?.frequency ?? 19000);
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!output || !input) return true;
    for (let index = 0; index < output.length; index++) {
      output[index] = this.demodulator.push(input[index] ?? 0, this.emit) * 0.12;
    }
    return true;
  }
}

registerProcessor('nightshift-sonar', SonarProcessor);
