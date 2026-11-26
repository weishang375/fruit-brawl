/* ==========================================================================
   game.js —— 主循环 / 操控分配 / 碰撞世界回调 / 回合流程 / HUD 与页面 UI
   ========================================================================== */

(function () {
  'use strict';

  const canvas  = document.getElementById('game');
  const ctx     = canvas.getContext('2d');
  const hudEl   = document.getElementById('hud');
  const presetGroup = document.getElementById('presetGroup');
  const roleGroup   = document.getElementById('roleGroup');
  const keymapEl    = document.getElementById('keymap');
  const overlay = document.getElementById('overlay');
  const ovIcon  = document.getElementById('overlayIcon');
  const ovTitle = document.getElementById('overlayTitle');
  const ovDesc  = document.getElementById('overlayDesc');
  const statusEl = document.getElementById('status');
  const btnStart   = document.getElementById('btnStart');
  const btnRestart = document.getElementById('btnRestart');

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width  = Math.round(CONFIG.canvas.w * dpr);
    canvas.height = Math.round(CONFIG.canvas.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function seatOf(f) { return CONTROL.seatText[f.controller] || 'AI'; }

  /* ------------------------------------------------------------------ */
  const Game = {
    state: 'ready',           // ready | fighting | over
    frozen: false,            // 回合已结束时冻结一切决策
    fighters: [],
    effects: new Effects(),
    input: Input,             // Fighter 通过 world.input 读键盘
    assign: {},               // 角色 id -> P1 / P2 / P3 / AI
    activeKeys: new Set(),    // 当前生效席位的按键（用于拦截浏览器默认行为）
    hudEls: {},
    winner: null,
    pendingWinner: null,
    overTimer: 0,
    autoTimer: 0,

    init: function () {
      setupCanvas();
      this.buildHUD();
      this.buildSetupUI();
      this.bindUI();
      // 只在对局中、且该键属于当前真人席位时才拦截空格/方向键的默认行为，
      // 这样未开局时键盘仍能正常操作页面按钮、滚动页面。
      Input.init(function (code) {
        return Game.state === 'fighting' && Game.activeKeys.has(code);
      });
      this.assign = Object.assign({}, CONTROL.defaultAssign);
      this.reset();

      // 图片异步加载；加载前自动使用程序化手绘兜底，不会白屏
      AssetStore.load().then(function () { Game.applyPageArt(); });
      window.addEventListener('resize', setupCanvas);

      let last = performance.now();
      function frame(now) {
        const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
        last = now;
        Game.update(dt);
        Game.render();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    },

    /* ------------------------- 生命周期 ------------------------- */
    reset: function () {
      this.fighters = CHARACTERS.map(function (def, i) { return new Fighter(def, i); });
      this.effects.clear();
      this.state = 'ready';
      this.frozen = false;
      this.winner = null;
      this.pendingWinner = null;
      this.overTimer = 0;
      this.autoTimer = 0;
      Input.clear();
      this.applyAssign();
      overlay.classList.remove('is-win');
      this.setOverlay('🔪', '案板已就位', '选好操控方案，点击「开始游戏」上场', true, true);
      this.setStatus('准备中 · ' + this.roleSummary() + ' · 按键见上方说明');
    },

    start: function () {
      if (this.state === 'over') this.reset();
      if (this.state === 'fighting') return;
      this.state = 'fighting';
      this.frozen = false;
      this.hideOverlay();
      Input.clear();
      // 让按钮失焦，避免空格/回车误触发「开始游戏」按钮
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const humans = this.fighters.filter(function (f) { return f.isHuman; }).length;
      this.setStatus(humans
        ? '混战中… ' + this.roleSummary() + ' · 按上方键位移动 / 挥刀'
        : '混战中… 全自动演示 · 三个角色由 AI 操控');
    },

    restart: function () {
      this.reset();
      this.start();
    },

    /* --------------------- 操控方案 / 角色分配 --------------------- */
    roleSummary: function () {
      return CHARACTERS.map(function (c) {
        return c.name + '=' + (Game.assign[c.id] || 'AI');
      }).join(' / ');
    },

    /** 把当前身份分配同步到 Fighter、按键集合和所有 UI */
    applyAssign: function () {
      for (let i = 0; i < this.fighters.length; i++) {
        const f = this.fighters[i];
        f.controller = this.assign[f.id] || 'AI';
      }

      const set = new Set();
      for (let i = 0; i < this.fighters.length; i++) {
        const keys = CONTROL.keys[this.fighters[i].controller];
        if (!keys) continue;
        ['up', 'down', 'left', 'right', 'attack'].forEach(function (a) {
          keys[a].forEach(function (code) { set.add(code); });
        });
      }
      this.activeKeys = set;

      this.syncRoleUI();
      this.syncPresetUI();
      this.syncKeymap();
      this.updateHUD(true);
    },

    buildSetupUI: function () {
      presetGroup.innerHTML = CONTROL.presets.map(function (p) {
        return '<button type="button" class="chip" data-preset="' + p.id + '">' + p.label + '</button>';
      }).join('');
      roleGroup.innerHTML = CHARACTERS.map(function (c) {
        return '<button type="button" class="chip chip-role" data-id="' + c.id + '">' +
                 c.emoji + ' ' + c.name + ' <b id="roletag-' + c.id + '">AI</b></button>';
      }).join('');
    },

    syncRoleUI: function () {
      CHARACTERS.forEach(function (c) {
        const role = Game.assign[c.id] || 'AI';
        const color = CONTROL.seatColor[role];
        const text  = CONTROL.seatText[role];

        const tag = document.getElementById('roletag-' + c.id);
        if (tag) { tag.textContent = text; tag.style.background = color; }

        const chip = roleGroup.querySelector('[data-id="' + c.id + '"]');
        if (chip) chip.dataset.role = role;

        const hudTag = document.getElementById('hprole-' + c.id);
        if (hudTag) { hudTag.textContent = text; hudTag.style.background = color; }
      });
    },

    syncPresetUI: function () {
      presetGroup.querySelectorAll('[data-preset]').forEach(function (btn) {
        const p = CONTROL.presets.find(function (x) { return x.id === btn.dataset.preset; });
        const same = p && CHARACTERS.every(function (c) {
          return (p.assign[c.id] || 'AI') === (Game.assign[c.id] || 'AI');
        });
        btn.classList.toggle('is-active', !!same);
      });
    },

    syncKeymap: function () {
      const parts = [];
      CHARACTERS.forEach(function (c) {
        const role = Game.assign[c.id] || 'AI';
        if (role === 'AI') return;
        const k = CONTROL.keys[role];
        if (!k) return;
        parts.push('<b style="background:' + CONTROL.seatColor[role] + '">' +
                   CONTROL.seatText[role] + '</b> ' + c.emoji + c.name + '：' + k.label);
      });
      if (!parts.length) parts.push('全自动演示 · 三个角色都由 AI 操控，无需按键');
      keymapEl.innerHTML = parts.join('<span class="keymap-sep">｜</span>');
    },

    /** 一键方案；切换即时生效，不打断当前对局 */
    setPreset: function (id) {
      const p = CONTROL.presets.find(function (x) { return x.id === id; });
      if (!p) return;
      this.assign = Object.assign({}, p.assign);
      this.applyAssign();
      this.setStatus('已切换「' + p.label + '」· ' + this.roleSummary() +
                     '（即时生效，点「重新开始」可重开一局）');
    },

    /** 点角色循环换身份；若目标席位已被占用，则与对方交换，保证席位唯一 */
    cycleRole: function (id) {
      const order = CONTROL.roles;
      const cur = this.assign[id] || 'AI';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      if (next !== 'AI') {
        const holder = CHARACTERS.find(function (c) {
          return c.id !== id && (Game.assign[c.id] || 'AI') === next;
        });
        if (holder) this.assign[holder.id] = cur;
      }
      this.assign[id] = next;
      this.applyAssign();
      this.setStatus('角色分配已更新 · ' + this.roleSummary() + '（即时生效）');
    },

    /* ------------------------- 每帧更新 ------------------------- */
    update: function (dt) {
      this.effects.update(dt);

      if (this.state !== 'ready') {
        for (let i = 0; i < this.fighters.length; i++) this.fighters[i].update(dt, this);
        this.updateHUD();
      }

      // 最后一人存活 -> 延迟一小会儿再宣布结果，让 KO 特效播完
      if (this.pendingWinner) {
        this.overTimer -= dt;
        if (this.overTimer <= 0) this.finishRound();
      }

      // 可选的自动开下一局
      if (this.state === 'over' && CONFIG.autoRestartDelay > 0) {
        this.autoTimer -= dt;
        if (this.autoTimer <= 0) this.restart();
      }
    },

    /* ------------------------- 渲染 ------------------------- */
    render: function () {
      const W = CONFIG.canvas.w, H = CONFIG.canvas.h;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#ffe9c4';
      ctx.fillRect(0, 0, W, H);

      drawBoard(ctx);

      // 按 y 排序绘制，制造前后遮挡层次
      const order = this.fighters.slice().sort(function (a, b) { return a.y - b.y; });
      for (let i = 0; i < order.length; i++) order[i].draw(ctx);
      this.effects.draw(ctx);
    },

    /* ------------------- 供 Fighter 调用的世界回调 ------------------- */
    onAttackStart: function (f) {
      this.effects.addSlash(f.x, f.y - 12, f.facing);
    },

    /** 攻击判定：距离 + 正面扇形 + 短暂无敌，一次挥刀只结算一次 */
    resolveHit: function (attacker) {
      const reach = attacker.def.attackRange + CONFIG.fighterRadius * 0.6;
      for (let i = 0; i < this.fighters.length; i++) {
        const foe = this.fighters[i];
        if (foe === attacker || !foe.isAlive || foe.invuln > 0) continue;
        const dx = foe.x - attacker.x, dy = foe.y - attacker.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > reach) continue;
        const front = dx * attacker.facing / dist;   // 是否位于刀锋朝向一侧
        if (front < CONFIG.hitCone) continue;
        foe.takeDamage(attacker.def.damage, attacker, this);
      }
    },

    onDamaged: function (f) {
      const el = this.hudEls[f.id];
      if (!el) return;
      el.card.classList.add('is-hit');
      clearTimeout(el.timer);
      el.timer = setTimeout(function () { el.card.classList.remove('is-hit'); }, 160);
    },

    onKO: function (victim, attacker) {
      this.setStatus('💥 ' + seatOf(victim) + ' ' + victim.name + ' 被 ' +
                     seatOf(attacker) + ' ' + attacker.name + ' 击倒，暂时退场！');
      if (CONFIG.respawnDelay > 0 || this.state !== 'fighting') return;
      const alive = this.fighters.filter(function (f) { return f.isAlive; });
      if (alive.length <= 1) {
        this.pendingWinner = alive.length === 1 ? alive[0] : attacker;
        this.overTimer = CONFIG.roundOverDelay;
        this.frozen = true;
      }
    },

    finishRound: function () {
      this.winner = this.pendingWinner;
      this.pendingWinner = null;
      this.state = 'over';
      this.frozen = true;
      const summary = this.fighters.map(function (f) {
        return f.name + ' ' + f.ko + ' KO';
      }).join(' · ');
      const wname = this.winner ? seatOf(this.winner) + ' ' + this.winner.name : '平局';
      this.setOverlay('🏆', wname + ' 获胜！',
        summary + '　点击「重新开始」再来一局', true);
      overlay.classList.add('is-win');       // 公告靠上，别挡住活下来的角色
      this.setStatus('本局结束 · ' + summary);
      this.autoTimer = CONFIG.autoRestartDelay;
    },

    /* ------------------------- HUD ------------------------- */
    buildHUD: function () {
      hudEl.innerHTML = CHARACTERS.map(function (c) {
        return '<div class="hp-card" id="hp-' + c.id + '" style="--tone:' + c.tone + '">' +
                 '<div class="hp-role" id="hprole-' + c.id + '">AI</div>' +
                 '<div class="hp-face">' + c.emoji + '</div>' +
                 '<div class="hp-main">' +
                   '<div class="hp-row"><span class="hp-name">' + c.name + '</span>' +
                     '<span class="hp-num" id="hpnum-' + c.id + '">100 / 100</span></div>' +
                   '<div class="hp-track"><div class="hp-fill" id="hpfill-' + c.id + '"></div></div>' +
                 '</div>' +
                 '<div class="hp-ko is-hidden" id="hpko-' + c.id + '">KO 0</div>' +
               '</div>';
      }).join('');

      CHARACTERS.forEach(function (c) {
        Game.hudEls[c.id] = {
          card: document.getElementById('hp-' + c.id),
          fill: document.getElementById('hpfill-' + c.id),
          num:  document.getElementById('hpnum-' + c.id),
          ko:   document.getElementById('hpko-' + c.id),
          timer: null
        };
      });
    },

    updateHUD: function (force) {
      for (let i = 0; i < this.fighters.length; i++) {
        const f = this.fighters[i], e = this.hudEls[f.id];
        if (!e) continue;
        // 值没变就不重复写 DOM，避免每帧无谓的重排
        const key = f.hp + '/' + f.ko;
        if (!force && e.key === key) continue;
        e.key = key;
        e.fill.style.width = (Math.max(0, f.hp / f.maxHp) * 100) + '%';
        e.num.textContent = Math.ceil(f.hp) + ' / ' + f.maxHp;
        e.card.classList.toggle('is-out', f.hp <= 0);
        if (f.ko > 0) {
          e.ko.textContent = 'KO ' + f.ko;
          e.ko.classList.remove('is-hidden');
        } else {
          e.ko.classList.add('is-hidden');
        }
      }
    },

    /* ------------------------- 页面 UI ------------------------- */
    setStatus: function (text) { statusEl.textContent = text; },

    setOverlay: function (icon, title, desc, show, atBottom) {
      ovIcon.textContent = icon;
      ovTitle.textContent = title;
      ovDesc.textContent = desc;
      // 准备提示靠下放，别挡住站在案板上方的角色；胜负公告居中
      overlay.classList.toggle('is-bottom', !!atBottom);
      overlay.classList.toggle('is-hidden', !show);
    },

    hideOverlay: function () { overlay.classList.add('is-hidden'); },

    /** 把 AI 生成的 UI 图贴到按钮 / 标题上；失败则保留 CSS 版本 */
    applyPageArt: function () {
      function useButtonArt(btn, src) {
        if (!src) return;
        const probe = new Image();
        probe.onload = function () {
          btn.querySelector('.btn-art').src = src;
          btn.classList.add('has-art');
        };
        probe.onerror = function () { console.warn('[素材] UI 图未找到，使用 CSS 按钮：' + src); };
        probe.src = src;
      }
      useButtonArt(btnStart,   ASSETS.btnStart);
      useButtonArt(btnRestart, ASSETS.btnRestart);

      if (ASSETS.logo) {
        const logoArt  = document.getElementById('logoArt');
        const logoText = document.getElementById('logoText');
        const probe = new Image();
        probe.onload = function () {
          logoArt.src = ASSETS.logo;
          logoArt.classList.remove('is-hidden');
          logoText.classList.add('is-hidden');
        };
        probe.src = ASSETS.logo;
      }
    },

    bindUI: function () {
      btnStart.addEventListener('click', function () { Game.start(); });
      btnRestart.addEventListener('click', function () { Game.restart(); });
      canvas.addEventListener('click', function () {
        if (Game.state === 'ready') Game.start();
      });

      // 方案 / 角色分配：事件委托，按钮由 buildSetupUI 动态生成
      presetGroup.addEventListener('click', function (e) {
        const b = e.target.closest('[data-preset]');
        if (b) Game.setPreset(b.dataset.preset);
      });
      roleGroup.addEventListener('click', function (e) {
        const b = e.target.closest('[data-id]');
        if (b) Game.cycleRole(b.dataset.id);
      });

      // 未开局 / 已结束时，空格或回车快捷开始、重开；对局中让位给游戏按键
      document.addEventListener('keydown', function (e) {
        if ((e.code === 'Space' || e.code === 'Enter') && Game.state !== 'fighting') {
          e.preventDefault();
          if (Game.state === 'ready') Game.start();
          else if (Game.state === 'over') Game.restart();
        }
      });
    }
  };

  // 调试句柄：浏览器控制台里可直接查看/调整战局（不影响正常运行）
  window.FruitBrawl = Game;

  Game.init();
})();
