/**
 * audio.js —— 基于 WebAudio 的合成音效（无外部音频资源）
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Audio = {
  ctx: null,
  muted: false,
  volume: 1,     // 主音量 0..1
  sfx: 1,        // 音效音量 0..1

  /** 初始化音频上下文（需在用户交互后调用才能出声） */
  init() {
    this.muted = SK.Util.load('sk.muted', false);
    if (SK.SETTINGS) {
      this.volume = SK.SETTINGS.volume != null ? SK.SETTINGS.volume : 1;
      this.sfx = SK.SETTINGS.sfx != null ? SK.SETTINGS.sfx : 1;
    }
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  /** 应用当前设置中的音量 */
  applyVolume() {
    if (SK.SETTINGS) {
      this.volume = SK.SETTINGS.volume != null ? SK.SETTINGS.volume : 1;
      this.sfx = SK.SETTINGS.sfx != null ? SK.SETTINGS.sfx : 1;
    }
  },

  /** 切换静音并持久化 */
  toggleMute() {
    this.muted = !this.muted;
    SK.Util.save('sk.muted', this.muted);
    return this.muted;
  },

  /**
   * 合成单个音调
   * @param {object} o {freq, to, dur, type, vol, delay}
   */
  tone(o) {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (o.delay || 0);
    const dur = o.dur || 0.1;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const vol = (o.vol || 0.18) * this.volume * this.sfx;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },

  /** 播放命名音效 */
  play(name) {
    if (this.muted || !this.ctx) return;
    switch (name) {
      case 'jump':
        this.tone({ freq: 320, to: 620, dur: 0.09, type: 'sine', vol: 0.14 });
        break;
      case 'shoot':
        this.tone({ freq: 900, to: 380, dur: 0.07, type: 'square', vol: 0.1 });
        break;
      case 'shotgun':
        this.tone({ freq: 420, to: 120, dur: 0.14, type: 'sawtooth', vol: 0.16 });
        break;
      case 'sniper':
        this.tone({ freq: 1100, to: 200, dur: 0.18, type: 'sawtooth', vol: 0.14 });
        break;
      case 'hit':
        this.tone({ freq: 240, to: 90, dur: 0.08, type: 'square', vol: 0.16 });
        break;
      case 'melee':
        this.tone({ freq: 520, to: 140, dur: 0.1, type: 'triangle', vol: 0.16 });
        break;
      case 'break':
        this.tone({ freq: 160, to: 60, dur: 0.14, type: 'sawtooth', vol: 0.14 });
        this.tone({ freq: 90, to: 50, dur: 0.16, type: 'square', vol: 0.1, delay: 0.04 });
        break;
      case 'explosion':
        this.tone({ freq: 180, to: 40, dur: 0.28, type: 'sawtooth', vol: 0.22 });
        this.tone({ freq: 80, to: 30, dur: 0.32, type: 'square', vol: 0.16, delay: 0.02 });
        break;
      case 'place':
        this.tone({ freq: 220, to: 120, dur: 0.06, type: 'triangle', vol: 0.12 });
        break;
      case 'coin':
        this.tone({ freq: 760, to: 1180, dur: 0.1, type: 'sine', vol: 0.13 });
        break;
      case 'buy':
        this.tone({ freq: 500, to: 900, dur: 0.09, type: 'triangle', vol: 0.14 });
        this.tone({ freq: 900, to: 1300, dur: 0.1, type: 'sine', vol: 0.1, delay: 0.09 });
        break;
      case 'deny':
        this.tone({ freq: 150, to: 110, dur: 0.14, type: 'square', vol: 0.12 });
        break;
      case 'die':
        this.tone({ freq: 420, to: 70, dur: 0.32, type: 'sawtooth', vol: 0.16 });
        break;
      case 'respawn':
        this.tone({ freq: 400, to: 900, dur: 0.2, type: 'sine', vol: 0.13 });
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => {
          this.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.16, delay: i * 0.12 });
        });
        break;
      case 'lose':
        [520, 400, 300, 200].forEach((f, i) => {
          this.tone({ freq: f, dur: 0.2, type: 'sawtooth', vol: 0.14, delay: i * 0.14 });
        });
        break;
      case 'step':
        this.tone({ freq: 120, dur: 0.03, type: 'square', vol: 0.05 });
        break;
      default:
        break;
    }
  }
};
