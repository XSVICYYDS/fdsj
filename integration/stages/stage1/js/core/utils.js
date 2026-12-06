/**
 * utils.js —— 通用工具：数学、矩形、颜色、本地存储、格式化
 */
window.SK = window.SK || {};

SK.Util = {
  /** 限制数值在 [min, max] 区间 */
  clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  },

  /** 线性插值 */
  lerp(a, b, t) {
    return a + (b - a) * t;
  },

  /** 指数平滑插值（与帧率无关） */
  damp(a, b, lambda, dt) {
    return b + (a - b) * Math.exp(-lambda * dt);
  },

  /** [min, max) 区间随机数 */
  rand(min, max) {
    return min + Math.random() * (max - min);
  },

  /** 随机整数（含两端） */
  randInt(min, max) {
    return Math.floor(min + Math.random() * (max - min + 1));
  },

  /** 从数组中随机取一个 */
  pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  },

  /** 取符号（-1 / 0 / 1） */
  sign(v) {
    return v < 0 ? -1 : (v > 0 ? 1 : 0);
  },

  /** 两点距离 */
  dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  },

  /** 两个 AABB 是否相交 */
  overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  },

  /** 点是否在矩形内 */
  pointIn(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  },

  /** 角度转弧度 */
  rad(deg) {
    return deg * Math.PI / 180;
  },

  /** 秒数格式化为 12.34 */
  fmtTime(sec) {
    return (Math.round(sec * 100) / 100).toFixed(2);
  },

  /** 本地存储读取（带默认值与异常保护） */
  load(key, def) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? def : JSON.parse(raw);
    } catch (e) {
      return def;
    }
  },

  /** 本地存储写入 */
  save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* 忽略隐私模式下的写入失败 */
    }
  },

  /** 绘制圆角矩形路径 */
  roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  },

  /** 深合并（target 被 src 覆盖，数组直接替换） */
  deepMerge(target, src) {
    if (!src || typeof src !== 'object') return target;
    Object.keys(src).forEach((k) => {
      const sv = src[k];
      if (sv && typeof sv === 'object' && !Array.isArray(sv)) {
        if (!target[k] || typeof target[k] !== 'object') target[k] = {};
        this.deepMerge(target[k], sv);
      } else {
        target[k] = sv;
      }
    });
    return target;
  },

  /**
   * 基于种子的可复现随机数生成器（mulberry32）
   * 用于程序化生成 500+ 关卡：同一 level 永远得到同一关卡。
   * @param {number} seed 整数种子
   * @returns {{next:function, range:function, int:function, pick:function, chance:function, shuffle:function}}
   */
  seeded(seed) {
    let s = (seed >>> 0) || 1;
    const next = function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      /** [min, max) 区间浮点随机 */
      range(min, max) { return min + next() * (max - min); },
      /** [min, max] 闭区间整数随机 */
      int(min, max) { return Math.floor(min + next() * (max - min + 1)); },
      /** 从数组中随机取一个 */
      pick(arr) { return arr[Math.floor(next() * arr.length)]; },
      /** 概率为 p 时返回 true */
      chance(p) { return next() < p; },
      /** 打乱数组副本（不修改原数组） */
      shuffle(arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
      }
    };
  }
};
