/**
 * 塔防大战 · 音效模块
 * 使用 WebAudio 实时合成音效，不依赖任何外部音频文件。
 */

TD.audio = {
  ctx: null,
  muted: false,
  unlocked: false,

  /**
   * 初始化音频上下文（需在用户首次交互后调用）
   */
  init: function () {
    if (TD.audio.ctx) {
      if (TD.audio.ctx.state === 'suspended') {
        TD.audio.ctx.resume();
      }
      return;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      TD.audio.ctx = new AC();
      TD.audio.unlocked = true;
    } catch (e) {
      TD.audio.ctx = null;
    }
  },

  /**
   * 播放一段振荡器音调
   * @param {Object} opt 参数：freq 起始频率、to 结束频率、dur 时长、vol 音量、type 波形
   */
  tone: function (opt) {
    var ctx = TD.audio.ctx;
    if (!ctx || TD.audio.muted) return;
    var now = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opt.type || 'square';
    osc.frequency.setValueAtTime(opt.freq, now);
    if (opt.to) osc.frequency.exponentialRampToValueAtTime(opt.to, now + opt.dur);
    gain.gain.setValueAtTime(opt.vol || 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opt.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + opt.dur + 0.02);
  },

  /**
   * 播放一段噪声（爆炸、命中类音效）
   * @param {Object} opt 参数：dur 时长、vol 音量、freq 低通截止频率
   */
  noise: function (opt) {
    var ctx = TD.audio.ctx;
    if (!ctx || TD.audio.muted) return;
    var dur = opt.dur || 0.2;
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = opt.freq || 900;
    var gain = ctx.createGain();
    gain.gain.value = opt.vol || 0.08;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  },

  /**
   * 按名称播放音效
   * @param {string} name 音效名
   */
  sfx: function (name) {
    if (!TD.audio.ctx || TD.audio.muted) return;
    switch (name) {
      case 'shoot':
        TD.audio.tone({ freq: 880, to: 420, dur: 0.06, vol: 0.03, type: 'square' });
        break;
      case 'cannon':
        TD.audio.tone({ freq: 220, to: 80, dur: 0.14, vol: 0.06, type: 'sawtooth' });
        break;
      case 'laser':
        TD.audio.tone({ freq: 1500, to: 600, dur: 0.18, vol: 0.04, type: 'sawtooth' });
        break;
      case 'tesla':
        TD.audio.tone({ freq: 1200, to: 300, dur: 0.12, vol: 0.04, type: 'square' });
        break;
      case 'boom':
        TD.audio.noise({ dur: 0.35, vol: 0.14, freq: 600 });
        TD.audio.tone({ freq: 160, to: 40, dur: 0.3, vol: 0.08, type: 'sine' });
        break;
      case 'place':
        TD.audio.tone({ freq: 520, to: 720, dur: 0.12, vol: 0.05, type: 'triangle' });
        break;
      case 'sell':
        TD.audio.tone({ freq: 700, to: 380, dur: 0.16, vol: 0.05, type: 'triangle' });
        break;
      case 'hit':
        TD.audio.tone({ freq: 320, to: 240, dur: 0.05, vol: 0.02, type: 'square' });
        break;
      case 'leak':
        TD.audio.tone({ freq: 180, to: 90, dur: 0.25, vol: 0.07, type: 'sawtooth' });
        break;
      case 'click':
        TD.audio.tone({ freq: 660, dur: 0.05, vol: 0.04, type: 'triangle' });
        break;
      case 'win':
        TD.audio.tone({ freq: 520, to: 1040, dur: 0.5, vol: 0.07, type: 'triangle' });
        break;
      case 'lose':
        TD.audio.tone({ freq: 400, to: 120, dur: 0.6, vol: 0.08, type: 'sawtooth' });
        break;
    }
  },

  /**
   * 设置静音状态
   * @param {boolean} v 是否静音
   */
  setMuted: function (v) {
    TD.audio.muted = !!v;
  }
};
