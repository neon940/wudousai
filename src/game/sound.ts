// Procedural Web Audio SFX engine for Cat.exe Duel Arena

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public bgmEnabled = true;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmUrgent = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public startBgm(): void {
    if (this.bgmTimer !== null) return;
    this.bgmStep = 0;
    const scheduleTick = () => {
      if (this.bgmTimer === null) return;
      if (!this.muted && this.bgmEnabled && this.ctx && this.ctx.state === 'running') {
        this.playBgmStep(this.ctx, this.bgmStep);
      }
      this.bgmStep = (this.bgmStep + 1) % 16;
      const stepMs = this.bgmUrgent ? 148 : 182;
      this.bgmTimer = window.setTimeout(scheduleTick, stepMs);
    };
    this.bgmTimer = window.setTimeout(scheduleTick, 180);
  }

  public setBgmUrgent(urgent: boolean): void {
    this.bgmUrgent = urgent;
  }

  public stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private playBgmStep(ctx: AudioContext, step: number): void {
    const t = ctx.currentTime;
    // Energetic Japanese Yo-scale / Naruto-dojo pentatonic shamisen riff (D minor pentatonic)
    const melody = [293.66, 0, 349.23, 392.0, 440.0, 0, 392.0, 349.23, 293.66, 349.23, 440.0, 523.25, 440.0, 0, 392.0, 329.63];
    const bass = [146.83, 0, 0, 0, 110.0, 0, 0, 0, 130.81, 0, 0, 0, 110.0, 0, 130.81, 0];

    const mFreq = melody[step];
    if (mFreq > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(mFreq * (this.bgmUrgent ? 1.06 : 1), t);
      g.gain.setValueAtTime(0.042, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    }

    const bFreq = bass[step];
    if (bFreq > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bFreq, t);
      osc.frequency.exponentialRampToValueAtTime(bFreq * 0.72, t + 0.14);
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    }

    // Crisp taiko/rim beat on off-beats
    if (step % 4 === 2) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(ctx, 0.04);
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2600;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.032, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      src.connect(filter).connect(ng).connect(ctx.destination);
      src.start(t);
    }
  }

  public dash(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.09);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  private noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public uiClick(pitch = 560): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.35, t + 0.06);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  public swipe(pitch = 1): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.11);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 * pitch, t);
    filter.frequency.exponentialRampToValueAtTime(420 * pitch, t + 0.1);
    filter.Q.value = 1.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
  }

  public hit(heavy = false, crit = false): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const jitter = 0.93 + Math.random() * 0.14;

    // 1. Deep punchy sub-bass thump (chest-rattling impact weight!)
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime((crit ? 150 : heavy ? 135 : 175) * jitter, t);
    sub.frequency.exponentialRampToValueAtTime(crit ? 26 : heavy ? 32 : 52, t + (crit ? 0.22 : heavy ? 0.17 : 0.09));
    subG.gain.setValueAtTime(crit ? 0.48 : heavy ? 0.38 : 0.24, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + (crit ? 0.24 : heavy ? 0.18 : 0.1));
    sub.connect(subG).connect(ctx.destination);
    sub.start(t);
    sub.stop(t + (crit ? 0.25 : heavy ? 0.19 : 0.11));

    // 2. Meaty mid-body crunch
    const mid = ctx.createOscillator();
    const midG = ctx.createGain();
    mid.type = heavy || crit ? 'sawtooth' : 'triangle';
    mid.frequency.setValueAtTime((crit ? 310 : heavy ? 240 : 290) * jitter, t);
    mid.frequency.exponentialRampToValueAtTime(60, t + (heavy ? 0.13 : 0.07));
    midG.gain.setValueAtTime(crit ? 0.24 : heavy ? 0.18 : 0.12, t);
    midG.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.14 : 0.08));
    mid.connect(midG).connect(ctx.destination);
    mid.start(t);
    mid.stop(t + (heavy ? 0.15 : 0.09));

    // 3. Crisp anime slap/crack transient
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, crit ? 0.16 : heavy ? 0.13 : 0.065);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = (crit ? 1350 : heavy ? 1100 : 1850) * jitter;
    filter.Q.value = 0.85;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(crit ? 0.38 : heavy ? 0.3 : 0.19, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + (crit ? 0.16 : heavy ? 0.13 : 0.065));
    src.connect(filter).connect(ng).connect(ctx.destination);
    src.start(t);
  }

  public meow(angry = false): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = angry ? 'sawtooth' : 'triangle';
    const base = angry ? 420 : 580;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (angry ? 1.45 : 1.25), t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = angry ? 1200 : 1600;
    filter.Q.value = 2.2;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  public hiss(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, t);
    filter.frequency.linearRampToValueAtTime(2200, t + 0.28);
    filter.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  public dogBark(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 0.14].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const f = idx === 0 ? 220 : 250;
      osc.frequency.setValueAtTime(f * 1.4, t + offset);
      osc.frequency.exponentialRampToValueAtTime(f * 0.6, t + offset + 0.11);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      g.gain.setValueAtTime(0.22, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.12);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.13);
    });
  }

  public substitute(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Naruto-style wood clack + smoke poof
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.08);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(260, t + 0.22);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(filter).connect(ng).connect(ctx.destination);
    src.start(t);
  }

  public glitch(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [520, 880, 660, 1180];
    notes.forEach((n, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(n, t + i * 0.038);
      g.gain.setValueAtTime(0.09, t + i * 0.038);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.038 + 0.035);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.038);
      osc.stop(t + i * 0.038 + 0.04);
    });
  }

  public ultimate(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Dramatic pentatonic power chord
    [220, 329.6, 440, 587.3].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.45);
      g.gain.setValueAtTime(0.14, t + i * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.03);
      osc.stop(t + 0.5);
    });
  }

  public gong(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [130, 196, 261.6, 392].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + 0.75);
      g.gain.setValueAtTime(0.16 / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.8);
    });
  }

  public cucumberBoing(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.24);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  public freezeDingDong(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Sparkling ice freeze "叮—咚!" crystal chime
    [1318.5, 1046.5, 1568, 2093].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.08);
      g.gain.setValueAtTime(0.16, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.42);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.45);
    });
  }

  public gumChew(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(590, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.13);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public gumPop(splat = false): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = splat ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(splat ? 280 : 620, t);
    osc.frequency.exponentialRampToValueAtTime(splat ? 95 : 1450, t + 0.09);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public perfectDodge(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Crisp anime flash-step / bullet-time chime!
    [880, 1318.5, 1760].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.032);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, t + i * 0.032 + 0.16);
      g.gain.setValueAtTime(0.16, t + i * 0.032);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.032 + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.032);
      osc.stop(t + i * 0.032 + 0.24);
    });
  }

  public catnipFizz(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.42);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(750, t + 0.4);
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);

    // Dreamy trippy shimmer chord
    [523.25, 659.25, 783.99, 987.77].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + idx * 0.04);
      osc.frequency.linearRampToValueAtTime(f * 1.08, t + 0.38);
      og.gain.setValueAtTime(0.07, t + idx * 0.04);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(og).connect(ctx.destination);
      osc.start(t + idx * 0.04);
      osc.stop(t + 0.44);
    });
  }

  public duckQuack(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.11);
    filter.type = 'bandpass';
    filter.frequency.value = 1350;
    filter.Q.value = 2.6;
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public parryClang(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Crisp Naruto-style metallic Guard/Counter CLANG!!
    [980, 1480, 2240].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + 0.28);
      g.gain.setValueAtTime(0.22 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  public grabSnap(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Heavy armor-shattering GRAB impact!
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.19);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  public scrollActivate(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [440, 659.25, 880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.025);
      g.gain.setValueAtTime(0.14, t + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.025 + 0.2);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.025);
      osc.stop(t + i * 0.025 + 0.22);
    });
  }

  public gooseHonk(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Hilarious aggressive village goose HONK-HONK!
    [0, 0.16].forEach((off) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(510, t + off);
      osc.frequency.exponentialRampToValueAtTime(320, t + off + 0.13);
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 3.2;
      g.gain.setValueAtTime(0.24, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.14);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(t + off);
      osc.stop(t + off + 0.15);
    });
  }

  public sharkSplash(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.36);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(1900, t + 0.12);
    filter.frequency.exponentialRampToValueAtTime(320, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  public fireWhoosh(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.34);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, t);
    filter.frequency.exponentialRampToValueAtTime(1100, t + 0.12);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.33);
    filter.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  public thunderCrack(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.26);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.34, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.18);
    og.gain.setValueAtTime(0.18, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(og).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public waterBlast(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.38);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(480, t + 0.36);
    filter.Q.value = 1.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  public windHowl(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.36);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(1650, t + 0.2);
    filter.frequency.exponentialRampToValueAtTime(520, t + 0.35);
    filter.Q.value = 4.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  public rockSmash(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.24);
    g.gain.setValueAtTime(0.36, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  public swordRing(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [1174.6, 1760, 2349.3].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.02);
      g.gain.setValueAtTime(0.12, t + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.02 + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(t + i * 0.02);
      osc.stop(t + i * 0.02 + 0.3);
    });
  }

  public truckHorn(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Iconic deep dual-tone Chinese heavy truck air horn ("叭—叭———!!")
    const blasts = [
      { start: 0, dur: 0.16 },
      { start: 0.21, dur: 0.44 },
    ];
    blasts.forEach((b) => {
      [185, 233, 370].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t + b.start);
        filter.type = 'lowpass';
        filter.frequency.value = 1100;
        g.gain.setValueAtTime(0.001, t + b.start);
        g.gain.linearRampToValueAtTime(idx === 2 ? 0.07 : 0.14, t + b.start + 0.025);
        g.gain.setValueAtTime(idx === 2 ? 0.06 : 0.12, t + b.start + b.dur - 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + b.start + b.dur);
        osc.connect(filter).connect(g).connect(ctx.destination);
        osc.start(t + b.start);
        osc.stop(t + b.start + b.dur + 0.02);
      });
    });
  }
}

export const sound = new SoundEngine();
