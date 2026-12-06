/**
 * fullscreen.js —— 全屏管理模块
 * 跨浏览器兼容（标准 / webkit / moz / ms），iOS 退化为视觉全屏（safe-area + 100dvh），
 * 安卓意外退出后自动拉回，保持持续全屏。
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Fullscreen = {
  shouldStay: false,       // 用户希望保持全屏（安卓退出后自动拉回）
  _visualOnly: false,      // 当前为 iOS 视觉全屏（无真正 Fullscreen API）
  _reattempting: false,    // 防止退出后无限重入

  /** 当前是否处于全屏（含视觉全屏） */
  isFullscreen() {
    if (this._visualOnly) return true;
    return !!(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
    );
  },

  /** 是否为 iOS 设备（iPhone/iPad，不支持真正全屏 API） */
  isIOS() {
    const ua = navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua);
    // iPadOS 13+ 会伪装成 Mac，但仍是触屏
    const ipadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    return ios || ipadOS;
  },

  /** 进入全屏 */
  enter() {
    this.shouldStay = true;
    const el = document.documentElement;
    const methods = ['requestFullscreen', 'webkitRequestFullscreen', 'mozRequestFullScreen', 'msRequestFullscreen'];
    let fn = null;
    for (let i = 0; i < methods.length; i++) {
      if (typeof el[methods[i]] === 'function') { fn = el[methods[i]]; break; }
    }
    // iOS 或无可用 API → 视觉全屏
    if (this.isIOS() || !fn) {
      this._enterVisual();
      return;
    }
    try {
      const p = fn.call(el);
      if (p && typeof p.catch === 'function') {
        p.catch(() => this._enterVisual());
      }
    } catch (e) {
      this._enterVisual();
    }
  },

  /** 进入视觉全屏（iOS 回退方案） */
  _enterVisual() {
    this._visualOnly = true;
    document.documentElement.classList.add('sk-visual-fs');
  },

  /** 退出视觉全屏 */
  _exitVisual() {
    this._visualOnly = false;
    document.documentElement.classList.remove('sk-visual-fs');
  },

  /** 退出全屏 */
  exit() {
    this.shouldStay = false;
    this._exitVisual();
    if (this.isFullscreen() && !this._visualOnly) {
      const methods = ['exitFullscreen', 'webkitExitFullscreen', 'mozCancelFullScreen', 'msExitFullscreen'];
      for (let i = 0; i < methods.length; i++) {
        if (typeof document[methods[i]] === 'function') {
          try { document[methods[i]](); } catch (e) {}
          break;
        }
      }
    }
  },

  /** 切换全屏状态 */
  toggle() {
    if (this.isFullscreen()) this.exit();
    else this.enter();
  },

  /** 初始化：监听全屏变化，安卓意外退出后自动拉回 */
  init() {
    const onChange = () => {
      // 已退出全屏且用户仍希望保持 → 自动拉回（仅真正全屏模式，iOS 视觉模式不处理）
      if (!this.isFullscreen() && this.shouldStay && !this._reattempting) {
        this._reattempting = true;
        setTimeout(() => {
          this._reattempting = false;
          if (this.shouldStay && !this.isFullscreen()) {
            this.enter();
          }
        }, 180);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    document.addEventListener('mozfullscreenchange', onChange);
    document.addEventListener('MSFullscreenChange', onChange);
  }
};
