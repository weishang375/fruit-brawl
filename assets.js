/* ==========================================================================
   assets.js —— 素材加载 + 程序化兜底绘制
   任何图片缺失/路径写错，游戏都会自动用 Canvas 手绘版本顶上，不会白屏。
   ========================================================================== */

const AssetStore = {
  map: {},

  /** 预加载所有会画到 Canvas 上的图片；失败的图片记为 null。 */
  load() {
    const sources = Object.assign({}, ASSETS.fighters, {
      slash: ASSETS.slash,
      board: ASSETS.board
    });

    const jobs = Object.keys(sources).map(function (key) {
      return new Promise(function (resolve) {
        const src = sources[key];
        if (!src) { AssetStore.map[key] = null; resolve(); return; }
        const img = new Image();
        img.onload  = function () { AssetStore.map[key] = img; resolve(); };
        img.onerror = function () { AssetStore.map[key] = null; console.warn('[素材] 加载失败：' + src); resolve(); };
        img.src = src;
      });
    });
    return Promise.all(jobs);
  },

  get(key) { return this.map[key] || null; }
};

/* --------------------------------------------------------------------------
   通用绘图小工具
   -------------------------------------------------------------------------- */
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y,     x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x,     y + h, rr);
  ctx.arcTo(x,     y + h, x,     y,     rr);
  ctx.arcTo(x,     y,     x + w, y,     rr);
  ctx.closePath();
}

/** 固定种子的伪随机，保证木纹每帧一致、不会闪 */
function makeRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const INK = '#2b2118';

/* --------------------------------------------------------------------------
   案板背景
   -------------------------------------------------------------------------- */
function drawBoard(ctx) {
  const b = CONFIG.board;
  const bg = AssetStore.get('board');

  ctx.save();
  roundRectPath(ctx, b.x, b.y, b.w, b.h, b.radius);
  ctx.clip();

  if (bg) {
    // 用了 AI 案板图：按 cover 方式铺满
    const s = Math.max(b.w / bg.naturalWidth, b.h / bg.naturalHeight);
    const dw = bg.naturalWidth * s, dh = bg.naturalHeight * s;
    ctx.drawImage(bg, b.x + (b.w - dw) / 2, b.y + (b.h - dh) / 2, dw, dh);
    ctx.fillStyle = 'rgba(255,244,220,.14)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
  } else {
    // 程序化木纹：暖奶油木色 + 手绘木纹线
    const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    g.addColorStop(0,   '#f6d59c');
    g.addColorStop(0.5, '#eec383');
    g.addColorStop(1,   '#e2ae6c');
    ctx.fillStyle = g;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    const rnd = makeRandom(20261115);
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = b.y + 18 + rnd() * (b.h - 36);
      const amp = 3 + rnd() * 7;
      ctx.beginPath();
      ctx.moveTo(b.x - 10, y);
      for (let x = b.x; x <= b.x + b.w + 10; x += 24) {
        ctx.lineTo(x, y + Math.sin((x + i * 37) * 0.012) * amp);
      }
      ctx.strokeStyle = 'rgba(150,92,40,' + (0.05 + rnd() * 0.07).toFixed(3) + ')';
      ctx.lineWidth = 1 + rnd() * 2.5;
      ctx.stroke();
    }
    // 几个木纹结疤
    for (let i = 0; i < 3; i++) {
      const cx = b.x + 120 + rnd() * (b.w - 240);
      const cy = b.y + 60  + rnd() * (b.h - 120);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 26 + rnd() * 14, 9 + rnd() * 5, -0.25, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(150,92,40,.11)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // 散落的彩色果肉丁（无血腥，纯装饰）
    const bits = ['#ff8fa3', '#ffd84d', '#8fe0a8', '#ff9ec4', '#74c9ff', '#ffb43d'];
    for (let i = 0; i < 30; i++) {
      const x = b.x + 24 + rnd() * (b.w - 48);
      const y = b.y + 24 + rnd() * (b.h - 48);
      const s = 3 + rnd() * 5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rnd() * Math.PI);
      ctx.fillStyle = bits[i % bits.length];
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = 'rgba(43,33,24,.35)';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, -s / 2, -s / 2, s, s * 0.8, 1.5);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // 边缘内高光
    const hi = ctx.createLinearGradient(b.x, b.y, b.x, b.y + 90);
    hi.addColorStop(0, 'rgba(255,255,255,.28)');
    hi.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hi;
    ctx.fillRect(b.x, b.y, b.w, 90);
  }
  ctx.restore();

  // 粗黑描边（案板轮廓）
  roundRectPath(ctx, b.x, b.y, b.w, b.h, b.radius);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // 内侧一圈浅色，增加厚度感
  roundRectPath(ctx, b.x + 9, b.y + 9, b.w - 18, b.h - 18, b.radius - 8);
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/* --------------------------------------------------------------------------
   程序化兜底角色（无图片时手绘，保证永远可玩）
   -------------------------------------------------------------------------- */
function drawFallbackFighter(ctx, f, H) {
  const S = H / 100;
  ctx.save();
  ctx.scale(S, S);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;

  // 腿
  ctx.fillStyle = f.toneDark; ctx.strokeStyle = INK;
  [-20, 20].forEach(function (lx) {
    roundRectPath(ctx, lx - 9, 28, 18, 20, 8);
    ctx.fill(); ctx.stroke();
  });

  // 身体（三种水果略有不同轮廓）
  ctx.beginPath();
  if (f.id === 'banana') {
    ctx.moveTo(-16, -42);
    ctx.bezierCurveTo(-38, -30, -34, 20, -8, 32);
    ctx.quadraticCurveTo(0, 36, 8, 32);
    ctx.bezierCurveTo(34, 20, 38, -30, 16, -42);
    ctx.quadraticCurveTo(0, -50, -16, -42);
  } else if (f.id === 'apple') {
    ctx.ellipse(0, -4, 37, 39, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-6, -44);
    ctx.bezierCurveTo(-40, -38, -40, 22, -6, 34);
    ctx.quadraticCurveTo(10, 38, 22, 28);
    ctx.bezierCurveTo(42, 8, 30, -40, 6, -44);
  }
  ctx.closePath();
  ctx.fillStyle = f.tone;
  ctx.fill(); ctx.stroke();

  // 果柄 / 叶子
  ctx.strokeStyle = INK; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(3, -55); ctx.stroke();
  ctx.fillStyle = '#8fe0a8'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(15, -55, 12, 6, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // 眼睛（眼白 + 瞳孔 + 生气眉毛）
  [-13, 13].forEach(function (ex) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(ex, -12, 8, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(ex + 1, -10, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (ex < 0) { ctx.moveTo(ex - 9, -25); ctx.lineTo(ex + 7, -19); }
    else        { ctx.moveTo(ex - 7, -19); ctx.lineTo(ex + 9, -25); }
    ctx.stroke();
  });
  // 腮红 + 嘴
  ctx.fillStyle = 'rgba(255,120,140,.65)';
  [-25, 25].forEach(function (bx) { ctx.beginPath(); ctx.arc(bx, 2, 5, 0, Math.PI * 2); ctx.fill(); });
  ctx.strokeStyle = INK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 6, 5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();

  // 手 + 小刀（刀尖朝上，带粗黑描边）
  ctx.fillStyle = f.tone; ctx.strokeStyle = INK; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(-34, 6, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.translate(-38, 4); ctx.rotate(-0.35);
  ctx.fillStyle = '#ffd84d';
  roundRectPath(ctx, -5, -2, 10, 20, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath();
  ctx.moveTo(-6, -2); ctx.lineTo(-6, -34); ctx.lineTo(0, -46); ctx.lineTo(6, -34); ctx.lineTo(6, -2);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * 在当前坐标系原点绘制角色（调用方负责 translate / 朝向翻转 / 旋转）。
 */
function drawFighterSprite(ctx, f) {
  const img = AssetStore.get(f.id);
  const H = CONFIG.spriteHeight;
  if (img) {
    const scale = H / img.naturalHeight;
    const w = img.naturalWidth * scale;
    ctx.drawImage(img, -w / 2, -H / 2 - 4, w, H);
  } else {
    drawFallbackFighter(ctx, f, H);
  }
}
