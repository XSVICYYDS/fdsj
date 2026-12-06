/**
 * store.js —— 起床战争商店面板（画布绘制，按玩家独立显示）
 */
window.SK = window.SK || {};
SK.UI = SK.UI || {};

SK.UI.Store = {
  /** 把价格对象格式化为文本 */
  formatCost(cost) {
    const map = { iron: '铁', gold: '金', diamond: '钻', emerald: '绿' };
    const parts = [];
    for (const k in cost) {
      parts.push(cost[k] + ' ' + map[k]);
    }
    return parts.length ? parts.join(' + ') : '免费';
  },

  /** 判断玩家能否负担某商品 */
  canAfford(p, item) {
    if (item.id === 'sell_wheat') return p.inv.wheat >= 3;
    for (const k in item.cost) {
      if ((p.inv[k] || 0) < item.cost[k]) return false;
    }
    return true;
  },

  /**
   * 计算商店面板与每一行的位置（渲染与鼠标点击命中检测共用）
   * @param {object} vp 视口 {x,y,w,h}
   * @param {number} count 商品数量
   * @returns {object} {x, y, w, h, rowH, rows:[{x,y,w,h,index}]}
   */
  layout(vp, count) {
    const W = 392;
    const rowH = 28;
    const H = 72 + count * rowH + 44;
    const x = vp.x + vp.w - W - 14;
    const y = vp.y + Math.max(14, (vp.h - H) / 2);
    const rows = [];
    for (let i = 0; i < count; i++) {
      rows.push({
        x: x + 10, y: y + 54 + i * rowH - 18,
        w: W - 20, h: rowH - 4, index: i
      });
    }
    return { x: x, y: y, w: W, h: H, rowH: rowH, rows: rows };
  },

  /**
   * 绘制商店面板
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} game 起床战争场景（提供 buy 等方法）
   * @param {object} p 玩家
   * @param {object} vp 视口
   */
  render(ctx, game, p, vp) {
    const items = SK.BW_ITEMS;
    const lay = this.layout(vp, items.length);
    const x = lay.x, y = lay.y, W = lay.w, H = lay.h, rowH = lay.rowH;

    // 遮罩
    ctx.save();
    ctx.fillStyle = 'rgba(4,8,12,0.35)';
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
    ctx.restore();

    SK.Core.R.panel(ctx, x, y, W, H, {
      fill: 'rgba(14,21,31,0.96)',
      border: 'rgba(255,209,102,0.36)',
      r: 12
    });

    SK.Core.R.text(ctx, '商店', x + 18, y + 34, { size: 20, color: SK.COLORS.gold, weight: 800 });
    SK.Core.R.text(ctx, '鼠标点哪买哪', x + 92, y + 33, {
      size: 12, color: 'rgba(170,190,210,0.8)', shadow: false
    });

    const idx = p.storeIndex || 0;
    const selected = items[idx] || items[0];
    const mouse = SK.Core.Input.mousePos();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = lay.rows[i];
      const iy = y + 54 + i * rowH;
      const active = i === idx;
      const hover = mouse.x >= row.x && mouse.x <= row.x + row.w &&
        mouse.y >= row.y && mouse.y <= row.y + row.h;
      const affordable = SK.UI.Store.canAfford(p, item);

      if (active || hover) {
        ctx.fillStyle = hover ? 'rgba(255,209,102,0.26)' : 'rgba(255,209,102,0.14)';
        SK.Util.roundRect(ctx, row.x, row.y, row.w, row.h, 6);
        ctx.fill();
        ctx.fillStyle = SK.COLORS.gold;
        ctx.fillRect(row.x, row.y, 3, row.h);
      }

      SK.Core.R.text(ctx, item.name, x + 20, iy - 2, {
        size: 13, color: active || hover ? '#ffeab2' : (affordable ? '#dbe6f3' : 'rgba(170,185,200,0.55)'),
        shadow: false
      });

      const costText = item.id === 'sell_wheat'
        ? '需 3 小麦'
        : SK.UI.Store.formatCost(item.cost);
      SK.Core.R.text(ctx, costText, x + W - 18, iy - 2, {
        size: 12, align: 'right', shadow: false,
        color: affordable ? SK.COLORS.ok : 'rgba(255,120,120,0.75)'
      });
    }

    // 选中项描述
    const descY = y + H - 38;
    SK.Core.R.text(ctx, selected.desc, x + 18, descY, {
      size: 12, color: 'rgba(180,200,220,0.9)', shadow: false
    });

    // 资源行
    const res = p.inv;
    const resY = y + H - 16;
    let rx = x + 18;
    const resColors = {
      iron: '#d8dde3', gold: '#f4c542', diamond: '#5ad0e6', emerald: '#35c26a'
    };
    const resNames = { iron: '铁', gold: '金', diamond: '钻', emerald: '绿' };
    ['iron', 'gold', 'diamond', 'emerald'].forEach((k) => {
      SK.Core.R.diamond(ctx, rx, resY - 4, 5, resColors[k]);
      SK.Core.R.text(ctx, resNames[k] + ' ' + (res[k] || 0), rx + 9, resY, {
        size: 12, color: '#cfe0f2', shadow: false
      });
      rx += 72;
    });

    // 操作提示
    SK.Core.R.text(ctx, '鼠标左键点击购买 · 右键/E 交互 · 空格 关闭', vp.x + vp.w / 2, vp.y + vp.h - 16, {
      size: 12, align: 'center', color: 'rgba(200,215,235,0.8)', shadow: false
    });
  }
};
