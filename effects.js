/* ==========================================================================
   effects.js —— 刀光、命中粒子、伤害飘字、KO 特效
   ========================================================================== */

class Effects {
  constructor() { this.clear(); }

  clear() {
    this.slashes = [];
    this.particles = [];
    this.texts = [];
  }

  /** 挥刀时生成一道刀光 */
  addSlash(x, y, facing) {
    this.slashes.push({ x: x, y: y, facing: facing, t: 0, life: 0.26 });
  }

  /** 命中时：彩色碎屑 + 伤害数字 */
  addHit(x, y, tone, damage) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 70 + Math.random() * 150;
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        r: 2.5 + Math.random() * 4, t: 0, life: 0.35 + Math.random() * 0.3,
        color: Math.random() < 0.45 ? '#ffffff' : tone
      });
    }
    this.texts.push({
      x: x, y: y - 34, text: '-' + damage, t: 0, life: 0.75,
      size: 26, color: '#ffffff', outline: INK
    });
  }

  /** 血量归零：星星爆开 + KO 字样 */
  addKO(x, y, tone) {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const sp = 110 + Math.random() * 160;
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        r: 3 + Math.random() * 4, t: 0, life: 0.55 + Math.random() * 0.35,
        color: ['#ffd84d', '#ff9ec4', '#8fe0a8', '#74c9ff', tone][i % 5]
      });
    }
    this.texts.push({
      x: x, y: y - 44, text: 'K.O.!', t: 0, life: 1.1,
      size: 34, color: '#ffd84d', outline: INK
    });
  }

  update(dt) {
    let i;
    for (i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].t += dt;
      if (this.slashes[i].t >= this.slashes[i].life) this.slashes.splice(i, 1);
    }
    for (i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.vx *= (1 - 2.2 * dt);
      if (p.t >= p.life) this.particles.splice(i, 1);
    }
    for (i = this.texts.length - 1; i >= 0; i--) {
      const q = this.texts[i];
      q.t += dt;
      q.y -= 42 * dt;
      if (q.t >= q.life) this.texts.splice(i, 1);
    }
  }

  draw(ctx) {
    // —— 刀光 ——
    this.slashes.forEach(function (s) {
      const k = s.t / s.life;                 // 0 -> 1
      const alpha = Math.sin(Math.min(1, k) * Math.PI) * 0.95;
      if (alpha <= 0.01) return;

      ctx.save();
      ctx.translate(s.x + s.facing * 42, s.y - 10);
      ctx.scale(s.facing, 1);
      ctx.rotate(-0.55 + k * 0.75);          // 一道挥砍的扫动
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.72;

      const img = AssetStore.get('slash');
      if (img) {
        const W = 152, H = W * img.naturalHeight / img.naturalWidth;
        ctx.drawImage(img, -W * 0.42, -H / 2, W, H);
      }
      // 无论有没有素材，都补一层手绘白色弧光，保证刀光永远可见
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.95).toFixed(3) + ')';
      ctx.lineWidth = 7 - k * 3;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#fff3b0';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(6, 0, 52, -1.15, 1.15);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,214,84,' + (alpha * 0.7).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(6, 0, 62, -1.0, 1.0);
      ctx.stroke();
      ctx.restore();
    });

    // —— 彩色碎屑 ——
    this.particles.forEach(function (p) {
      const a = 1 - p.t / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    });

    // —— 伤害 / KO 飘字 ——
    this.texts.forEach(function (q) {
      const k = q.t / q.life;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - k) * 1.8);
      ctx.translate(q.x, q.y);
      const pop = k < 0.18 ? 1 + (0.18 - k) * 2.2 : 1;
      ctx.scale(pop, pop);
      ctx.font = '900 ' + q.size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = q.outline;
      ctx.strokeText(q.text, 0, 0);
      ctx.fillStyle = q.color;
      ctx.fillText(q.text, 0, 0);
      ctx.restore();
    });
  }
}
