/**
 * Pure Web Audio API ambient soundscape mixer for Study Space.
 * Generates rain, cafe warmth, soft lo-fi drone, and subtle vinyl crackle
 * completely locally with zero external audio files.
 */

export type AmbientChannel = 'rain' | 'cafe' | 'lofi' | 'vinyl';

export type AmbientLevels = Record<AmbientChannel, number>; // 0..100

interface ChannelNodes {
  gain: GainNode;
  cleanup: () => void;
}

function createNoiseBuffer(
  ctx: AudioContext,
  type: 'white' | 'pink' | 'brown' | 'vinyl',
  seconds = 3
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'white') {
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
  } else if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
  } else if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 2.8;
    }
  } else {
    // Subtle vinyl crackle pops
    for (let i = 0; i < length; i += 1) {
      const r = Math.random();
      if (r > 0.9992) {
        data[i] = (Math.random() * 2 - 1) * 0.6;
      } else if (r > 0.995) {
        data[i] = (Math.random() * 2 - 1) * 0.08;
      } else {
        data[i] = (Math.random() * 2 - 1) * 0.008;
      }
    }
  }

  return buffer;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channels: Partial<Record<AmbientChannel, ChannelNodes>> = {};
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildChannel(channel: AmbientChannel): ChannelNodes | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.masterGain);

    if (channel === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'pink', 4);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 320;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      src.start();

      return {
        gain,
        cleanup: () => {
          src.stop();
          src.disconnect();
          hp.disconnect();
          lp.disconnect();
          gain.disconnect();
        },
      };
    }

    if (channel === 'cafe') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'brown', 4);
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;

      // Gentle breathing murmur LFO
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      src.connect(lp);
      lp.connect(gain);
      src.start();
      lfo.start();

      return {
        gain,
        cleanup: () => {
          src.stop();
          lfo.stop();
          src.disconnect();
          lfo.disconnect();
          lfoGain.disconnect();
          lp.disconnect();
          gain.disconnect();
        },
      };
    }

    if (channel === 'vinyl') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'vinyl', 3);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1200;

      src.connect(hp);
      hp.connect(gain);
      src.start();

      return {
        gain,
        cleanup: () => {
          src.stop();
          src.disconnect();
          hp.disconnect();
          gain.disconnect();
        },
      };
    }

    // Cozy warm lo-fi harmonic pad (Fmaj7 low chord)
    const freqs = [174.61, 220.0, 261.63, 329.63];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480;
    const padScale = ctx.createGain();
    padScale.gain.value = 0.14;
    lp.connect(padScale);
    padScale.connect(gain);

    const oscs = freqs.map((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (i - 1.5) * 4;
      osc.connect(lp);
      osc.start();
      return osc;
    });

    return {
      gain,
      cleanup: () => {
        oscs.forEach((o) => {
          o.stop();
          o.disconnect();
        });
        lp.disconnect();
        padScale.disconnect();
        gain.disconnect();
      },
    };
  }

  public sync(active: boolean, masterVolume: number, levels: AmbientLevels): void {
    if (this.disposed) return;
    if (!active) {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(0, now, 0.08);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      Math.max(0, Math.min(1, masterVolume / 100)) * 0.75,
      now,
      0.08
    );

    (['rain', 'cafe', 'lofi', 'vinyl'] as AmbientChannel[]).forEach((ch) => {
      const target = Math.max(0, Math.min(1, levels[ch] / 100));
      if (target > 0 && !this.channels[ch]) {
        const built = this.buildChannel(ch);
        if (built) this.channels[ch] = built;
      }
      const node = this.channels[ch];
      if (node) {
        const scale = ch === 'vinyl' ? 0.25 : ch === 'lofi' ? 0.45 : ch === 'cafe' ? 0.55 : 0.42;
        node.gain.gain.setTargetAtTime(target * scale, now, 0.1);
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    (Object.keys(this.channels) as AmbientChannel[]).forEach((ch) => {
      try {
        this.channels[ch]?.cleanup();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.channels = {};
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore close errors
      }
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
