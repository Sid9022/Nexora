import React, { useEffect, useRef } from 'react';

interface Props {
  active: boolean;
  color?: string;
}

// Web Audio API AnalyserNode-driven waveform. Falls back gracefully if
// getUserMedia is unavailable or denied.
export function VoiceWaveform({ active, color = '#E8A33D' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!active) {
      cancelAnimationFrame(rafRef.current);
      cleanupAudio();
      clearCanvas();
      return;
    }

    let cancelled = false;

    async function setup() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }

        streamRef.current = stream;
        const audioCtx = new AudioContext();
        ctxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;
        draw();
      } catch {
        // No mic permission — show a static placeholder waveform
        drawStatic();
      }
    }

    function draw() {
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;
      if (!canvas || !analyser) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const data = new Uint8Array(analyser.frequencyBinCount);

      function frame() {
        if (!canvas || !analyser) return;
        analyser.getByteFrequencyData(data);
        const ctx2 = canvas.getContext('2d')!;
        ctx2.clearRect(0, 0, canvas.width, canvas.height);

        const barCount = data.length;
        const barW = canvas.width / barCount;
        const halfH = canvas.height / 2;

        for (let i = 0; i < barCount; i++) {
          const v = data[i] / 255;
          const barH = Math.max(2, v * halfH * 1.6);
          const x = i * barW;
          ctx2.fillStyle = color;
          ctx2.globalAlpha = 0.5 + v * 0.5;
          ctx2.fillRect(x, halfH - barH / 2, Math.max(1, barW - 1), barH);
        }
        ctx2.globalAlpha = 1;
        rafRef.current = requestAnimationFrame(frame);
      }

      rafRef.current = requestAnimationFrame(frame);
    }

    function drawStatic() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const halfH = canvas.height / 2;

      function frame() {
        ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
        const bars = 16;
        const barW = canvas!.width / bars;
        for (let i = 0; i < bars; i++) {
          const v = 0.1 + Math.abs(Math.sin(Date.now() / 600 + i * 0.5)) * 0.4;
          const barH = Math.max(2, v * halfH);
          ctx!.fillStyle = color;
          ctx!.globalAlpha = 0.3 + v * 0.4;
          ctx!.fillRect(i * barW, halfH - barH / 2, Math.max(1, barW - 1), barH);
        }
        ctx!.globalAlpha = 1;
        rafRef.current = requestAnimationFrame(frame);
      }
      rafRef.current = requestAnimationFrame(frame);
    }

    setup();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      cleanupAudio();
    };
  }, [active, color]);

  function cleanupAudio() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close();
    ctxRef.current = null;
    analyserRef.current = null;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  return (
    <canvas
      ref={canvasRef}
      width={120}
      height={32}
      className="opacity-90"
      aria-hidden="true"
    />
  );
}
