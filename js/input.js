/* ==========================================================================
   input.js —— 键盘输入状态（真人席位专用）
   只负责「哪些键正被按住」，不做任何游戏决策；决策在 Fighter.thinkHuman 里。
   这样键盘、手柄、触屏今后都能替换成别的实现，不用改角色逻辑。
   ========================================================================== */

const Input = {
  down: Object.create(null),
  shouldCapture: null,        // 由 Game 注入：判断该键是否要拦截浏览器默认行为

  init: function (shouldCapture) {
    this.shouldCapture = shouldCapture;
    const self = this;

    window.addEventListener('keydown', function (e) {
      if (self.shouldCapture && self.shouldCapture(e.code)) e.preventDefault();
      self.down[e.code] = true;
    });
    window.addEventListener('keyup', function (e) {
      if (self.shouldCapture && self.shouldCapture(e.code)) e.preventDefault();
      self.down[e.code] = false;
    });
    // 切出窗口时清空按键，避免回来后角色一直朝一个方向跑
    window.addEventListener('blur', function () { self.clear(); });
  },

  clear: function () { this.down = Object.create(null); },

  /** 一组按键里有没有任意一个正被按住 */
  pressed: function (codes) {
    for (let i = 0; i < codes.length; i++) {
      if (this.down[codes[i]]) return true;
    }
    return false;
  },

  /** 把方向键换算成 -1..1 的二维轴；斜向归一化，不会比直线快 */
  axis: function (keys) {
    let x = 0, y = 0;
    if (this.pressed(keys.left))  x -= 1;
    if (this.pressed(keys.right)) x += 1;
    if (this.pressed(keys.up))    y -= 1;
    if (this.pressed(keys.down))  y += 1;
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x: x, y: y };
  },

  attack: function (keys) { return this.pressed(keys.attack); }
};
