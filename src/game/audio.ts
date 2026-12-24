import type { ImpactMaterial } from './impactFx';

/**
 * Lightweight Web Audio synthesizer for crisp fantasy/arcane sound effects.
 * Safely unlocks on first user gesture and supports mute toggling.
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.createNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private get ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  public playSlash(comboIndex: number): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;

    // Arcane swoosh noise
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const baseFreq = comboIndex === 2 ? 420 : 620 + comboIndex * 180;
      filter.frequency.setValueAtTime(baseFreq * 1.9, now);
      filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.16);
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.2);
    }

    // Metallic arcane chime
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const pitch = comboIndex === 2 ? 360 : 520 + comboIndex * 110;
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + 0.14);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.12, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCrystalCast(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [880, 1320, 1760];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.025);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.15, now + i * 0.025 + 0.12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, now + i * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.025 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.025);
      osc.stop(now + i * 0.025 + 0.2);
    });
  }

  public playRuneCharge(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.55);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.1);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.52);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playRuneExplode(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;

    // Resonant sub boom
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(190, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.55);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.62);

    // Burst noise
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.48);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      src.connect(filter).connect(ng).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.52);
    }

    // Harmonic ring
    [523.25, 783.99, 1046.5].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }

  public playDodge(): void {
    const ctx = this.ready;
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playHit(heavy = false): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 180 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 48 : 85, now + (heavy ? 0.19 : 0.1));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = heavy ? 1100 : 1800;

    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.22 : 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.22 : 0.12));

    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.24 : 0.14));
  }

  public playPlayerHurt(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playLockOn(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    // Classic bright Zelda Z-target double chime
    [1046.5, 1396.9].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.05);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.1, now + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.15);
    });
  }

  public playChestFanfare(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    const arpeggio = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    arpeggio.forEach((f, i) => {
      const start = now + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + (i === arpeggio.length - 1 ? 0.65 : 0.22));
      osc.connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + (i === arpeggio.length - 1 ? 0.68 : 0.24));
    });
  }

  public playAltarHeal(): void {
    const ctx = this.ready;
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((f, i) => {
      const start = now + i * 0.04;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.7);
      osc.connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.72);
    });
  }

  // ---------------------------------------------------------------------------
  // Impactos e magias da região nova
  // ---------------------------------------------------------------------------
  private readonly lastPlayed = new Map<string, number>();

  /** Evita o mesmo som várias vezes no mesmo instante (golpe que pega em três coisas). */
  private tooSoon(key: string, ctx: AudioContext, gap = 0.05): boolean {
    const last = this.lastPlayed.get(key) ?? -1;
    if (ctx.currentTime - last < gap) return true;
    this.lastPlayed.set(key, ctx.currentTime);
    return false;
  }

  /** Nota que desliza de f0 a f1 e some. */
  private tone(ctx: AudioContext, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Chiado filtrado que desliza de f0 a f1; attack > 0 faz o som crescer antes de sumir. */
  private hiss(ctx: AudioContext, type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0, attack = 0.004): void {
    if (!this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  /** A lâmina (ou magia) bateu em algo que não quebrou. */
  public playImpact(material: ImpactMaterial, heavy = false): void {
    const ctx = this.ready;
    if (!ctx || this.tooSoon(material, ctx)) return;
    const k = 0.92 + Math.random() * 0.16; // cada batida sai um pouco diferente
    const v = heavy ? 1.3 : 1;
    if (material === 'cristal') {
      this.tone(ctx, 'triangle', 2100 * k, 1700 * k, 0.16, 0.06 * v);
      this.tone(ctx, 'sine', 3150 * k, 2900 * k, 0.24, 0.035 * v, 0.01);
      this.hiss(ctx, 'highpass', 3500, 5000, 0.7, 0.07, 0.1 * v);
    } else if (material === 'pedra') {
      this.tone(ctx, 'square', 1250 * k, 900 * k, 0.05, 0.035 * v);
      this.tone(ctx, 'triangle', 190 * k, 85, 0.11, 0.16 * v);
      this.hiss(ctx, 'bandpass', 1900 * k, 700, 1.2, 0.1, 0.22 * v);
    } else if (material === 'folha') {
      this.hiss(ctx, 'bandpass', 3800 * k, 2000, 0.8, 0.22, 0.16 * v, 0, 0.03);
      this.hiss(ctx, 'bandpass', 5200 * k, 2800, 1, 0.16, 0.09 * v, 0.07, 0.02);
    } else {
      this.tone(ctx, 'triangle', 330 * k, 150, 0.09, 0.2 * v);
      this.hiss(ctx, 'bandpass', 900 * k, 400, 2, 0.08, 0.2 * v);
    }
  }

  /** Barril, vaso ou golem se despedaçando. */
  public playBreak(material: ImpactMaterial): void {
    const ctx = this.ready;
    if (!ctx || this.tooSoon(`quebra-${material}`, ctx)) return;
    const k = 0.92 + Math.random() * 0.16;
    if (material === 'madeira') {
      this.tone(ctx, 'triangle', 240 * k, 70, 0.16, 0.26);
      for (let i = 0; i < 4; i++) this.hiss(ctx, 'bandpass', (1500 - i * 220) * k, 450, 2.2, 0.08, 0.26 - i * 0.04, i * 0.035 + Math.random() * 0.015);
    } else {
      const base = material === 'cristal' ? 1900 : material === 'pedra' ? 420 : 1150;
      this.hiss(ctx, 'highpass', base * 1.6, base * 2.2, 0.7, 0.18, 0.2);
      this.tone(ctx, 'triangle', base * 0.18, 60, 0.14, 0.18);
      // Cacos caindo um depois do outro
      for (let i = 0; i < 6; i++) {
        const f = base * (1 + Math.random() * 0.9);
        this.tone(ctx, 'triangle', f, f * 0.86, 0.09, 0.055, 0.03 + i * 0.04 + Math.random() * 0.02);
      }
    }
  }

  public playVortex(): void {
    const ctx = this.ready;
    if (!ctx) return;
    this.hiss(ctx, 'bandpass', 260, 1100, 1.4, 1.1, 0.55, 0, 0.35);
    this.hiss(ctx, 'bandpass', 900, 280, 1.4, 1.5, 0.4, 0.8, 0.3);
    this.tone(ctx, 'sine', 130, 260, 0.9, 0.14);
  }

  public playShieldUp(): void {
    const ctx = this.ready;
    if (!ctx) return;
    [660, 990, 1320].forEach((f, i) => this.tone(ctx, 'triangle', f, f * 1.02, 0.35, 0.07, i * 0.06));
    this.hiss(ctx, 'highpass', 2500, 6000, 0.7, 0.3, 0.05, 0, 0.1);
  }

  public playShieldBlock(): void {
    const ctx = this.ready;
    if (!ctx) return;
    this.tone(ctx, 'square', 880, 820, 0.12, 0.045);
    this.tone(ctx, 'triangle', 1480, 1400, 0.3, 0.1);
    this.tone(ctx, 'triangle', 220, 110, 0.14, 0.2);
  }

  public playBladeWave(): void {
    const ctx = this.ready;
    if (!ctx) return;
    this.hiss(ctx, 'bandpass', 2400, 500, 1.6, 0.4, 0.26, 0, 0.03);
    this.tone(ctx, 'sawtooth', 520, 130, 0.32, 0.06);
  }

  /** Espada do Guardião no chão. */
  public playSlam(): void {
    const ctx = this.ready;
    if (!ctx) return;
    this.tone(ctx, 'sine', 120, 36, 0.45, 0.42);
    this.hiss(ctx, 'lowpass', 1400, 120, 0.8, 0.4, 0.4);
    for (let i = 0; i < 5; i++) this.hiss(ctx, 'bandpass', 700 + Math.random() * 900, 400, 3, 0.07, 0.12, 0.15 + i * 0.06);
  }

  public playManaPickup(): void {
    const ctx = this.ready;
    if (!ctx || this.tooSoon('mana', ctx)) return;
    this.tone(ctx, 'sine', 990, 1320, 0.1, 0.08);
    this.tone(ctx, 'sine', 1480, 1980, 0.14, 0.06, 0.06);
  }

  /** Tempo quase parando (desce) ou voltando ao normal (sobe). */
  public playTimeShift(slowing: boolean): void {
    const ctx = this.ready;
    if (!ctx) return;
    const [a, b] = slowing ? [620, 150] : [180, 640];
    this.tone(ctx, 'sine', a, b, slowing ? 0.45 : 0.22, 0.12);
    this.tone(ctx, 'triangle', a * 1.5, b * 1.5, slowing ? 0.4 : 0.2, 0.05);
    this.hiss(ctx, 'bandpass', a * 3, b * 3, 1.2, slowing ? 0.4 : 0.2, 0.1, 0, 0.05);
  }
}
