type MotionPermission = typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };

export async function mattressSensor(onSample: (sample: number[], at: number) => void) {
  if (typeof DeviceMotionEvent === 'undefined') throw new Error('This browser does not expose a motion sensor.');
  const motion = DeviceMotionEvent as MotionPermission;
  if (motion.requestPermission && await motion.requestPermission() !== 'granted') {
    throw new Error('Motion permission was declined. You can allow it and try again.');
  }
  const sum = [0, 0, 0];
  let count = 0;
  let binStart = performance.now();
  const listen = (event: DeviceMotionEvent) => {
    const values = event.accelerationIncludingGravity;
    if (!values || values.x === null || values.y === null || values.z === null) return;
    const at = performance.now();
    if (at - binStart >= 50) {
      if (count) onSample(sum.map((value) => value / count), binStart + 25);
      sum.fill(0);
      count = 0;
      binStart = at - (at - binStart) % 50;
    }
    sum[0] += values.x;
    sum[1] += values.y;
    sum[2] += values.z;
    count++;
  };
  window.addEventListener('devicemotion', listen);
  return () => window.removeEventListener('devicemotion', listen);
}
