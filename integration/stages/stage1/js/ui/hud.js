/**
 * hud.js —— 画布内 HUD 组件（玩家信息卡、横幅、进度条）
 */
window.SK = window.SK || {};
SK.UI = SK.UI || {};

SK.UI.HUD = {
  /**
   * 绘制玩家信息卡
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} o {x,y,w,name,color,hp,maxHp,rows,badge}
   */
  card(ctx, o) {
    const w = o.w || 244;
    const rows = o.rows || [];
    // 高度随附加行数量增长，保证纵向堆叠不越界
    const h = 68 + rows.length * 16;
    const x = o.x;
    const y = o.y;

    SK.Core.R.panel(ctx, x, y, w, h, { fill: 'rgba(10,16,24,0.82)', border: 'rgba(120,190,255,0.22)', r: 10 });

    // 队伍色条
    ctx.fillStyle = o.color;
    ctx.fillRect(x, y + 8, 4, h - 16);

    // 名字
    SK.Core.R.text(ctx, o.name, x + 14, y + 24, { size: 14, color: o.color, weight: 700 });

    // 生命条
    const hpPct = SK.Util.clamp(o.hp / o.maxHp, 0, 1);
    SK.Core.R.bar(ctx, x + 14, y + 32, w - 28, 8, hpPct,
      hpPct > 0.5 ? SK.COLORS.ok : (hpPct > 0.25 ? SK.COLORS.gold : SK.COLORS.danger),
      { r: 4, border: 'rgba(255,255,255,0.12)' });

    // 附加行：纵向堆叠，避免长文本重叠
    rows.forEach((r, i) => {
      SK.Core.R.text(ctx, r.text, x + 14, y + 52 + i * 16, {
        size: 12, color: r.color || 'rgba(190,210,230,0.9)', shadow: false
      });
    });

    if (o.badge) {
      SK.Core.R.text(ctx, o.badge, x + w - 12, y + 22, {
        size: 12, align: 'right', color: 'rgba(160,190,220,0.75)', shadow: false
      });
    }
  },

  /**
   * 视口顶部横幅
   * @param {object} o {vp, text, sub, color}
   */
  banner(ctx, o) {
    const vp = o.vp;
    const cx = vp.x + vp.w / 2;
    SK.Core.R.text(ctx, o.text, cx, vp.y + 46, {
      size: 22, align: 'center', color: o.color || '#e9eef5', weight: 700
    });
    if (o.sub) {
      SK.Core.R.text(ctx, o.sub, cx, vp.y + 68, {
        size: 12, align: 'center', color: 'rgba(175,195,215,0.85)', shadow: false
      });
    }
  },

  /**
   * 进度条（跑酷用）
   * @param {object} o {x,y,w,h,pct,color,label}
   */
  progress(ctx, o) {
    SK.Core.R.bar(ctx, o.x, o.y, o.w, o.h || 6, o.pct, o.color || SK.COLORS.ok,
      { r: 3, border: 'rgba(255,255,255,0.14)' });
    if (o.label) {
      SK.Core.R.text(ctx, o.label, o.x + o.w, o.y - 6, {
        size: 11, align: 'right', color: 'rgba(180,200,220,0.8)', shadow: false
      });
    }
  },

  /** 居中提示（操作说明） */
  hint(ctx, vp, text, y) {
    SK.Core.R.text(ctx, text, vp.x + vp.w / 2, y || (vp.y + vp.h - 22), {
      size: 12, align: 'center', color: 'rgba(170,190,210,0.62)', shadow: false
    });
  },

  /** 资源小图标 + 数量 */
  resource(ctx, o) {
    const color = o.color || SK.COLORS.gold;
    SK.Core.R.diamond(ctx, o.x, o.y - 4, 5, color);
    SK.Core.R.text(ctx, String(o.value), o.x + 10, o.y, {
      size: 12, color: '#e6eef8', shadow: false
    });
  }
};
