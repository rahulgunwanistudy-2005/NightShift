<script lang="ts">
  import { onMount } from 'svelte';

  let { values, tone = 'green', label = 'Breathing signal waveform' }: {
    values: number[]; tone?: string; label?: string;
  } = $props();
  let canvas: HTMLCanvasElement;
  let width = $state(0);
  let height = $state(0);
  let ready = $state(false);
  let scale = 1;
  const colors: Record<string, string> = { green: '#237448', red: '#b82f32', amber: '#936012', moving: '#936012', warming: '#65786e' };

  onMount(() => {
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
    });
    resize.observe(canvas);
    ready = true;
    return () => resize.disconnect();
  });

  $effect(() => {
    const samples = values;
    const active = tone;
    const w = width;
    const h = height;
    if (!ready || !w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelWidth = Math.round(w * dpr);
    const pixelHeight = Math.round(h * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#dce8dd';
    ctx.beginPath();
    const columns = w < 520 ? 8 : 14;
    for (let i = 1; i < columns; i++) {
      const x = Math.round(i * w / columns) + 0.5;
      ctx.moveTo(x, 0); ctx.lineTo(x, h);
    }
    for (let i = 1; i < 6; i++) {
      const y = Math.round(i * h / 6) + 0.5;
      ctx.moveTo(0, y); ctx.lineTo(w, y);
    }
    ctx.stroke();
    if (samples.length < 2) return;
    const magnitudes = samples.map(Math.abs).sort((a, b) => a - b);
    const target = magnitudes[Math.floor(samples.length * 0.92)];
    if (target > 1e-9 && active !== 'red') scale = Math.max(target, scale * 0.93);
    const lineColor = colors[active] ?? colors.green;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const windowLength = 240;
    const start = 1 - samples.length / windowLength;
    for (let i = 0; i < samples.length; i++) {
      const x = (start + i / (windowLength - 1)) * w;
      const fraction = Math.max(-1.1, Math.min(1.1, samples[i] / scale));
      const y = h / 2 - fraction * h * 0.36;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const area = ctx.createLinearGradient(0, 0, 0, h);
    area.addColorStop(0, lineColor + '30');
    area.addColorStop(1, lineColor + '03');
    ctx.lineTo(w, h);
    ctx.lineTo(start * w, h);
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();
  });
</script>

<div class="canvas-wrap" role="img" aria-label={label}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>

<style>
  .canvas-wrap, canvas { display: block; width: 100%; height: 100%; }
</style>
