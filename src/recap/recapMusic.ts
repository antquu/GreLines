const DROP_AT = 60.9;
const MUSIC_URL = `/assets/recap/music.mp3#t=${DROP_AT}`;
const FADE_IN = 2;
const RESUME_FADE = 0.8;
const FADE_OUT = 0.7;
const VOLUME = 0.6;
const MUTE_KEY = 'greLines_recapMuted';

export function recapMusicMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberRecapMuted(muted: boolean) {
  try {
    if (muted) window.localStorage.setItem(MUTE_KEY, '1');
    else window.localStorage.removeItem(MUTE_KEY);
  } catch {
    // storage blocked
  }
}

export class RecapMusic {
  private audio: HTMLAudioElement;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private graphTried = false;
  private started = false;
  private pauseTimer = 0;
  private rampFrame = 0;

  constructor() {
    this.audio = new Audio(MUSIC_URL);
    this.audio.preload = 'auto';
    this.audio.addEventListener('loadedmetadata', () => {
      if (this.audio.currentTime < DROP_AT - 1) this.audio.currentTime = DROP_AT;
    });
    this.audio.addEventListener('ended', () => {
      this.audio.currentTime = DROP_AT;
      this.audio.play().catch(() => {});
    });
  }

  private graph() {
    if (this.graphTried) return;
    this.graphTried = true;
    try {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      const context = new Context();
      const source = context.createMediaElementSource(this.audio);
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(context.destination);
      this.context = context;
      this.gain = gain;
    } catch {
      this.context = null;
      this.gain = null;
    }
  }

  private ramp(target: number, seconds: number) {
    cancelAnimationFrame(this.rampFrame);
    if (this.gain && this.context) {
      const now = this.context.currentTime;
      const param = this.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(target, now + Math.max(0.01, seconds));
      return;
    }
    // ios ignores audio.volume, so this path is only a fallback
    const from = this.audio.volume;
    const start = performance.now();
    const step = (time: number) => {
      const t = Math.min(1, (time - start) / (seconds * 1000));
      this.audio.volume = from + (target - from) * t;
      if (t < 1) this.rampFrame = requestAnimationFrame(step);
    };
    this.rampFrame = requestAnimationFrame(step);
  }

  async start(): Promise<boolean> {
    window.clearTimeout(this.pauseTimer);
    this.graph();
    if (!this.gain) this.audio.volume = 0;
    try {
      await this.context?.resume();
      if (!this.started && this.audio.currentTime < DROP_AT - 1) this.audio.currentTime = DROP_AT;
      await this.audio.play();
    } catch {
      return false;
    }
    this.ramp(VOLUME, this.started ? RESUME_FADE : FADE_IN);
    this.started = true;
    return true;
  }

  stop(seconds = FADE_OUT) {
    this.ramp(0, seconds);
    window.clearTimeout(this.pauseTimer);
    this.pauseTimer = window.setTimeout(() => this.audio.pause(), seconds * 1000 + 50);
  }

  dispose() {
    this.stop();
    window.setTimeout(() => {
      this.audio.removeAttribute('src');
      this.audio.load();
      this.context?.close().catch(() => {});
    }, FADE_OUT * 1000 + 200);
  }
}
