/* ==========================================================================
   fighter.js —— 角色类：AI / 真人双控制模式
     controller === 'AI'        -> thinkAI()    自动寻敌、靠近、挥刀（原版行为）
     controller === 'P1/P2/P3'  -> thinkHuman() 完全由键盘输入驱动
   移动、朝向、攻击判定、碰撞、受击、绘制两套模式共用，保证规则一致。
   ========================================================================== */

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);

class Fighter {
  constructor(def, index) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.tone = def.tone;
    this.toneDark = def.toneDark;
    this.index = index;
    // 身份由 Game.applyAssign() 统一写入；这里给一个合理默认值
    this.controller = CONTROL.defaultAssign[def.id] || 'AI';
    this.reset(CONFIG.spawns[index]);
  }

  reset(spawn) {
    const b = CONFIG.board;
    this.x = b.x + spawn.x * b.w;
    this.y = b.y + spawn.y * b.h;
    this.hp = this.def.hp;
    this.maxHp = this.def.hp;
    this.ko = 0;

    this.kx = 0; this.ky = 0;                 // 击退速度
    this.facing = this.index === 2 ? -1 : 1;  // 1 朝右 / -1 朝左
    this.state = 'alive';                     // alive | attacking | down | out
    this.cooldown = 0.35 + Math.random() * 0.55;
    this.invuln = 0;
    this.hitFlash = 0;

    this.attackElapsed = 0;
    this.attackHitDone = false;

    this.targetId = null;
    this.targetHold = 0;
    this.wobblePhase = Math.random() * TAU;
    this.animTime = Math.random() * 10;
    this.downTime = 0;
  }

  get isAlive() { return this.state === 'alive' || this.state === 'attacking'; }
  get isHuman() { return this.controller !== 'AI'; }
  get attackDuration() {
    const a = CONFIG.attack;
    return a.windup + a.active + a.recover;
  }

  /* ----------------------------- 共用工具 ----------------------------- */
  /** 选目标：距离优先 + 残血诱惑 + 一点随机，并保持目标一小段时间避免抖动 */
  pickTarget(fighters) {
    const foes = fighters.filter(f => f !== this && f.isAlive);
    if (!foes.length) return null;

    const held = foes.find(f => f.id === this.targetId);
    if (held && this.targetHold > 0) return held;

    let best = null, bestScore = Infinity;
    foes.forEach(f => {
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      let score = d * (0.88 + Math.random() * 0.28);
      // 越激进的角色越爱追残血（香蕉 > 苹果 > 芒果）
      if (f.hp < f.maxHp * 0.55) score *= 1.30 - 0.40 * this.def.aggression;
      if (score < bestScore) { bestScore = score; best = f; }
    });
    this.targetId = best ? best.id : null;
    this.targetHold = 0.5 + Math.random() * 0.7;
    return best;
  }

  nearestFoe(fighters) {
    let best = null, bd = Infinity;
    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      if (f === this || !f.isAlive) continue;
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /* ----------------------------- AI 思考 ----------------------------- */
  /** 原版自动乱斗：自动寻敌、靠近、绕走、在刀程内挥刀 */
  thinkAI(world) {
    const target = this.pickTarget(world.fighters);
    if (!target) return { mvx: 0, mvy: 0 };

    const dx = target.x - this.x, dy = target.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist, ny = dy / dist;
    const px = -ny, py = nx;                       // 垂直于连线的方向
    const wob = Math.sin(this.animTime * 2.4 * this.def.wobble + this.wobblePhase) * 0.42;
    const spd = this.def.speed;

    if (this.state !== 'attacking') this.facing = dx >= 0 ? 1 : -1;

    let mvx = 0, mvy = 0;
    if (dist > this.def.attackRange * 0.82) {
      // 靠近：朝目标直线冲刺，叠加一点横向摆动，避免三方永远排成一条线
      mvx = nx * spd + px * wob * spd;
      mvy = ny * spd + py * wob * spd;
    } else if (dist < this.def.attackRange * 0.48) {
      // 贴太近：稍微后退，留出挥刀空间
      mvx = -nx * spd * 0.35 + px * wob * spd;
      mvy = -ny * spd * 0.35 + py * wob * spd;
    } else {
      // 进入攻击距离：绕着对手横向游走
      mvx = px * wob * spd * 1.1;
      mvy = py * wob * spd * 1.1;
    }

    // 低概率闪避：察觉对手正在出招就后撤一步
    if (target.state === 'attacking' && dist < this.def.attackRange * 1.2 && Math.random() < 0.018) {
      mvx = -nx * spd * 1.4; mvy = -ny * spd * 1.4;
    }

    // 冷却好了、在刀程内、大致同一水平线 -> 挥刀
    if (this.state === 'alive' && this.cooldown <= 0 &&
        dist <= this.def.attackRange && Math.abs(dy) < 72) {
      this.startAttack(target, world);
    }
    return { mvx: mvx, mvy: mvy };
  }

  /* ---------------------------- 真人操作 ---------------------------- */
  /** 键盘驱动：方向键移动、攻击键挥刀；AI 不插手任何决策 */
  thinkHuman(world) {
    const keys = CONTROL.keys[this.controller];
    if (!keys) return { mvx: 0, mvy: 0 };

    const input = world.input;
    const ax = input.axis(keys);
    const spd = this.def.speed * CONTROL.moveScale;
    const mvx = ax.x * spd, mvy = ax.y * spd;

    // 朝向：优先跟随左右输入；没有左右输入时辅助转向最近的敌人（只转朝向）
    if (ax.x !== 0) {
      this.facing = ax.x > 0 ? 1 : -1;
    } else if (CONTROL.autoFaceNearest && this.state !== 'attacking') {
      const near = this.nearestFoe(world.fighters);
      if (near) this.facing = near.x >= this.x ? 1 : -1;
    }

    // 攻击键：冷却好了就出刀，按住可连斩
    if (this.state === 'alive' && this.cooldown <= 0 && input.attack(keys)) {
      this.startAttack(null, world);   // 传 null = 保持玩家当前朝向，不自动瞄准
    }
    return { mvx: mvx, mvy: mvy };
  }

  /* --------------------------- 攻击流程 --------------------------- */
  startAttack(target, world) {
    this.state = 'attacking';
    this.attackElapsed = 0;
    this.attackHitDone = false;
    this.cooldown = this.def.cooldown;
    if (target) this.facing = target.x >= this.x ? 1 : -1;  // AI 出招瞬间锁定朝向
    world.onAttackStart(this);
  }

  updateAttack(dt, world) {
    this.attackElapsed += dt;
    const a = CONFIG.attack;
    if (!this.attackHitDone && this.attackElapsed >= a.windup) {
      this.attackHitDone = true;
      world.resolveHit(this);          // 真正的攻击判定只在这一帧发生
    }
    if (this.attackElapsed >= this.attackDuration) this.state = 'alive';
  }

  /* --------------------------- 主更新 --------------------------- */
  update(dt, world) {
    this.animTime += dt;
    this.cooldown   = Math.max(0, this.cooldown - dt);
    this.invuln     = Math.max(0, this.invuln - dt);
    this.hitFlash   = Math.max(0, this.hitFlash - dt);
    this.targetHold -= dt;

    if (!this.isAlive) { this.updateDown(dt); return; }

    let mvx = 0, mvy = 0;
    if (!world.frozen) {
      const move = this.isHuman ? this.thinkHuman(world) : this.thinkAI(world);
      mvx = move.mvx; mvy = move.mvy;
    }

    if (this.state === 'attacking') this.updateAttack(dt, world);
    this.applyPhysics(dt, mvx, mvy, world);
  }

  /* --------------------------- 物理 --------------------------- */
  applyPhysics(dt, mvx, mvy, world) {
    const damp = Math.exp(-CONFIG.friction * dt);
    this.kx *= damp; this.ky *= damp;

    this.x += (mvx + this.kx) * dt;
    this.y += (mvy + this.ky) * dt;

    this.clampToBoard();

    // 角色之间的圆形碰撞：互相推开，避免叠在一起
    const r = CONFIG.fighterRadius;
    const minDist = r * 1.65;
    world.fighters.forEach(other => {
      if (other === this || !other.isAlive || !this.isAlive) return;
      let dx = this.x - other.x, dy = this.y - other.y;
      let d = Math.hypot(dx, dy);
      if (d < 0.001) { dx = 1; dy = 0; d = 1; }
      if (d < minDist) {
        const push = (minDist - d) * CONFIG.separation;
        this.x  += dx / d * push;  this.y  += dy / d * push;
        other.x -= dx / d * push;  other.y -= dy / d * push;
      }
    });

    this.clampToBoard();   // 分离之后可能又被推出边界，再夹一次
  }

  clampToBoard() {
    const b = CONFIG.board, r = CONFIG.fighterRadius + 8;
    const minX = b.x + r, maxX = b.x + b.w - r;
    const minY = b.y + r, maxY = b.y + b.h - r;
    if (this.x < minX) { this.x = minX; this.kx = Math.abs(this.kx) * 0.3; }
    if (this.x > maxX) { this.x = maxX; this.kx = -Math.abs(this.kx) * 0.3; }
    if (this.y < minY) { this.y = minY; this.ky = Math.abs(this.ky) * 0.3; }
    if (this.y > maxY) { this.y = maxY; this.ky = -Math.abs(this.ky) * 0.3; }
  }

  /* --------------------------- 受击 / 阵亡 --------------------------- */
  takeDamage(amount, attacker, world) {
    if (!this.isAlive || this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = CONFIG.hitInvuln;
    this.hitFlash = 0.16;

    const dx = this.x - attacker.x, dy = this.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    this.kx += dx / d * CONFIG.knockback;
    this.ky += dy / d * CONFIG.knockback;

    world.effects.addHit(this.x, this.y - 18, this.tone, amount);
    world.onDamaged(this);

    if (this.hp <= 0) {
      this.state = 'down';
      this.downTime = 0;
      attacker.ko += 1;
      world.effects.addKO(this.x, this.y, this.tone);
      world.onKO(this, attacker);
    }
    return true;
  }

  updateDown(dt) {
    this.downTime += dt;
    if (CONFIG.respawnDelay > 0 && this.downTime >= CONFIG.respawnDelay) {
      this.respawn();
    } else if (CONFIG.respawnDelay === 0 && this.downTime >= CONFIG.downAnimTime) {
      this.state = 'out';                  // 暂时退场：本局不再上场
    }
  }

  respawn() {
    const b = CONFIG.board;
    this.x = b.x + 90 + Math.random() * (b.w - 180);
    this.y = b.y + 90 + Math.random() * (b.h - 180);
    this.hp = this.maxHp;
    this.state = 'alive';
    this.downTime = 0;
    this.kx = this.ky = 0;
    this.invuln = 0.8;
    this.cooldown = 0.45;
    this.targetHold = 0;
  }

  /* --------------------------- 绘制 --------------------------- */
  drawSeatRing(ctx) {
    const col = CONTROL.seatColor[this.controller];
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = this.isAlive ? 0.9 : 0.35;
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -this.animTime * 26;   // 流动虚线，一眼看出谁归玩家管
    ctx.beginPath();
    ctx.ellipse(0, 31, 40, 13, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  draw(ctx) {
    if (this.state === 'out') return;

    if (this.isHuman) this.drawSeatRing(ctx);

    // 地面阴影（不随角色翻转/旋转）
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#7a4a1f';
    ctx.beginPath();
    ctx.ellipse(0, 30, 30, 9, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    let scale = 1, rot = 0, alpha = 1, dropY = 0, lunge = 0;
    if (this.state === 'down') {
      const k = Math.min(1, this.downTime / CONFIG.downAnimTime);
      rot = this.facing * k * 1.55;
      scale = 1 - k * 0.72;
      alpha = 1 - k * 0.82;
      dropY = k * 22;
    }
    if (this.state === 'attacking') {
      const k = Math.min(1, this.attackElapsed / this.attackDuration);
      const swing = Math.sin(k * Math.PI);
      lunge = this.facing * swing * 13;
      rot += this.facing * swing * 0.18;
    }
    const bob = this.isAlive ? Math.sin(this.animTime * 9) * 2.5 : 0;

    ctx.save();
    ctx.translate(this.x + lunge, this.y + bob + dropY);
    ctx.globalAlpha = alpha;
    ctx.rotate(rot);
    // 素材里小刀画在角色左侧：朝右时需要镜像，刀尖才会指向敌人
    ctx.scale(-this.facing * scale, scale);
    if (this.invuln > 0 && this.state !== 'down' && Math.floor(this.animTime * 22) % 2 === 0) {
      ctx.globalAlpha *= 0.72;               // 复活/受击短暂无敌的闪烁
    }
    drawFighterSprite(ctx, this);

    // 受击白闪
    if (this.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (this.hitFlash / 0.16) * 0.55 * alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, -8, 34, 44, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 头顶迷你血条：只在掉血后出现，避免满血时像一顶小帽子
    if (this.isAlive && this.hp < this.maxHp) drawMiniHp(ctx, this);
    // 头顶席位徽章
    if (this.isHuman && this.isAlive) drawSeatTag(ctx, this);
  }
}

function drawSeatTag(ctx, f) {
  const y = f.y - CONFIG.spriteHeight / 2 - (f.hp < f.maxHp ? 36 : 22);
  ctx.save();
  ctx.translate(f.x, y);
  ctx.fillStyle = CONTROL.seatColor[f.controller];
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, TAU);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '900 11px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CONTROL.seatText[f.controller], 0, 1);
  ctx.restore();
}

function drawMiniHp(ctx, f) {
  const w = 56, h = 8, y = f.y - CONFIG.spriteHeight / 2 - 18;
  const x = f.x - w / 2;
  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#6b4a2c';
  roundRectPath(ctx, x, y, w, h, 2);
  ctx.fill(); ctx.stroke();
  const ratio = clamp(f.hp / f.maxHp, 0, 1);
  if (ratio > 0) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 2);
    ctx.clip();
    ctx.fillStyle = f.tone;
    ctx.fillRect(x, y, w * ratio, h);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fillRect(x, y, w * ratio, h * 0.45);
    ctx.restore();
  }
  ctx.restore();
}
