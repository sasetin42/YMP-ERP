class AudioFeedback {
  private context: AudioContext | null = null;
  private resumed = false;

  private initContext() {
    if (!this.context && typeof window !== 'undefined') {
      this.context = new (window.AudioContext || (window as any).webkitAudioContext)();
      if (this.context.state === 'suspended') {
        const resume = () => {
          if (this.context && this.context.state === 'suspended') {
            this.context.resume().then(() => { this.resumed = true; }).catch(() => {});
          }
          document.removeEventListener('click', resume);
          document.removeEventListener('touchstart', resume);
          document.removeEventListener('keydown', resume);
        };
        document.addEventListener('click', resume, { once: true });
        document.addEventListener('touchstart', resume, { once: true });
        document.addEventListener('keydown', resume, { once: true });
      } else {
        this.resumed = true;
      }
    }
    return this.context;
  }

  private ensureReady() {
    const ctx = this.initContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') return null;
    return ctx;
  }

  async playStartup() {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(40, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 1.2);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(100, now);
    filter.frequency.exponentialRampToValueAtTime(2000, now + 1.2);
    filter.Q.setValueAtTime(10, now);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 1.5);
  }

  async playSuccess() {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    const frequencies = [523.25, 659.25, 783.99, 1046.50];

    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.05);

      oscGain.gain.setValueAtTime(0, now + i * 0.05);
      oscGain.gain.linearRampToValueAtTime(0.1, now + i * 0.05 + 0.02);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.3);

      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.3);
    });

    masterGain.connect(ctx.destination);
  }

  async playWarning() {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();

    [0, 0.2].forEach((delay, i) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 440 : 349.23, now + delay);

      oscGain.gain.setValueAtTime(0, now + delay);
      oscGain.gain.linearRampToValueAtTime(0.1, now + delay + 0.05);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.3);

      osc.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(now + delay);
      osc.stop(now + delay + 0.3);
    });

    masterGain.connect(ctx.destination);
  }

  async playError() {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();

    [0, 0.1, 0.2].forEach((delay) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now + delay);
      osc.frequency.linearRampToValueAtTime(55, now + delay + 0.1);

      oscGain.gain.setValueAtTime(0, now + delay);
      oscGain.gain.linearRampToValueAtTime(0.12, now + delay + 0.02);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(300, now + delay);

      osc.connect(filter);
      filter.connect(oscGain);
      oscGain.connect(masterGain);

      osc.start(now + delay);
      osc.stop(now + delay + 0.12);
    });

    masterGain.connect(ctx.destination);
  }

  async playDetected() {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3000, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.015);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.015);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.015);
  }

  playVoice(text: string, options: { rate?: number; pitch?: number; volume?: number } = {}) {
    if (!('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = options.rate ?? 0.95;
    utterance.pitch = options.pitch ?? 1.0;
    utterance.volume = options.volume ?? 1.0;

    const voices = window.speechSynthesis.getVoices();
    const phVoice = voices.find(v =>
      v.lang === 'en-PH' ||
      v.lang === 'fil-PH' ||
      v.lang === 'tl-PH' ||
      v.lang.startsWith('en-PH') ||
      v.lang.startsWith('fil') ||
      v.lang.startsWith('tl') ||
      v.name.toLowerCase().includes('philippines') ||
      v.name.toLowerCase().includes('filipino')
    );

    if (phVoice) {
      utterance.voice = phVoice;
    } else {
      const englishVoice = voices.find(v => v.lang.startsWith('en-'));
      if (englishVoice) utterance.voice = englishVoice;
    }

    window.speechSynthesis.speak(utterance);
  }
}

export const audioFeedback = new AudioFeedback();
