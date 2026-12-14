import workletUrl from '../audio/sonar-worklet.ts?worker&url';

export async function sonarSensor(context: AudioContext, frequency: number, onSample: (sample: number[], at: number) => void) {
  if (!navigator.mediaDevices?.getUserMedia || !context.audioWorklet) {
    throw new Error('Sonar requires a browser with microphone access over HTTPS.');
  }
  if (frequency >= context.sampleRate / 2) throw new Error('This device cannot sample that frequency. Choose a lower carrier or mattress mode.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  try {
    await context.audioWorklet.addModule(workletUrl);
    const source = context.createMediaStreamSource(stream);
    const processing = new AudioWorkletNode(context, 'nightshift-sonar', { processorOptions: { frequency } });
    processing.port.onmessage = (event) => onSample(event.data as number[], performance.now());
    source.connect(processing).connect(context.destination);
    return () => {
      processing.port.close();
      processing.disconnect();
      source.disconnect();
      stream.getTracks().forEach((track) => track.stop());
    };
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
}
