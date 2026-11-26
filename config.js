/* ==========================================================================
   config.js —— 全局配置（想换素材 / 调数值 / 改键位，只改这个文件）
   ==========================================================================
   【怎么替换 AI 生成的图片】
   1. 把新图放进 assets/ 目录（或任意相对 index.html 的路径）；
   2. 修改下面 ASSETS 里对应的 src 字符串；
   3. 刷新浏览器即可，无需改其它代码。
   留空字符串 '' = 不启用该图，自动使用「程序化手绘兜底」（游戏照样能跑）。
   ========================================================================== */

const ASSETS = {
  // —— 三个角色立绘（推荐透明底 PNG；白底图可跑 tools/prepare_assets.py 自动抠图）——
  fighters: {
    banana: 'assets/char-banana.png',
    apple:  'assets/char-apple.png',
    mango:  'assets/char-mango.png'
  },

  // —— 刀光特效 ——
  slash: 'assets/fx-slash.png',

  // —— 案板背景：默认留空 = 用 Canvas 程序化绘制的木纹案板 ——
  //     想用 AI 生成的案板图，改成 'assets/bg-board.png' 即可
  board: '',

  // —— 页面 UI 素材 ——
  logo:       'assets/ui-title.png',
  btnStart:   'assets/ui-btn-start.png',
  btnRestart: 'assets/ui-btn-restart.png',

  // 血条参考素材（仅备份用；HUD 血条由 CSS 动态绘制，才能随血量实时变化）
  hpBar: 'assets/ui-hpbar.png'
};

/* --------------------------------------------------------------------------
   玩法数值
   -------------------------------------------------------------------------- */
const CONFIG = {
  canvas: { w: 960, h: 560 },

  // 案板边界（角色中心会被限制在这个矩形内，不会跑出案板）
  board: { x: 34, y: 34, w: 892, h: 492, radius: 46 },

  maxHp: 100,

  // 阵亡后「暂时退场」的秒数：
  //   0    = 回合制：阵亡者本局不再上场，最后存活者获胜（默认）
  //   > 0  = 无尽乱斗：阵亡者隔 N 秒满血复活，永远打下去
  respawnDelay: 0,

  // 决出胜负后自动开下一局的秒数（0 = 等玩家点「重新开始」）
  autoRestartDelay: 0,

  roundOverDelay: 1.0,   // 最后一击后延迟宣布胜利，让 KO 特效播完
  downAnimTime: 1.05,    // 倒地动画时长（秒）

  // 物理
  friction: 5.2,         // 击退速度衰减（越大停得越快）
  knockback: 235,        // 被击中时的击退冲量
  separation: 0.55,      // 角色互相推开的强度
  hitInvuln: 0.10,       // 受击后的短暂无敌，防止同帧被多次判定

  // 攻击节奏（秒）：前摇 -> 判定帧 -> 收招
  attack: { windup: 0.10, active: 0.16, recover: 0.14 },
  hitCone: 0.30,         // 命中判定：正面夹角余弦阈值（越小范围越窄）
  spriteHeight: 116,     // 角色在画布上的绘制高度（像素）
  fighterRadius: 36,     // 碰撞圆半径

  // 出生点（相对案板比例）
  spawns: [
    { x: 0.20, y: 0.50 },
    { x: 0.50, y: 0.28 },
    { x: 0.80, y: 0.68 }
  ]
};

/* --------------------------------------------------------------------------
   三个角色的战斗数值（AI 与真人操控共用同一套属性，保证公平）
   -------------------------------------------------------------------------- */
const CHARACTERS = [
  {
    id: 'banana', name: '香蕉', emoji: '🍌',
    tone: '#ffd84d', toneDark: '#e8a91f',
    hp: 100, speed: 152, damage: 7,  attackRange: 96,  cooldown: 0.68,
    aggression: 1.15, wobble: 1.30,
    desc: '灵活快手，出刀频率最高'
  },
  {
    id: 'apple', name: '苹果', emoji: '🍎',
    tone: '#ff6b6b', toneDark: '#d63f4b',
    hp: 100, speed: 132, damage: 9,  attackRange: 100, cooldown: 0.84,
    aggression: 1.00, wobble: 0.90,
    desc: '攻守均衡，最擅长追击残血'
  },
  {
    id: 'mango', name: '芒果', emoji: '🥭',
    tone: '#ffb43d', toneDark: '#e07d1c',
    hp: 100, speed: 112, damage: 12, attackRange: 112, cooldown: 1.02,
    aggression: 0.88, wobble: 0.65,
    desc: '慢但刀重，攻击距离最远'
  }
];

/* --------------------------------------------------------------------------
   操控设置 —— 默认「2 位真人玩家 + 1 个 AI 对手」
   --------------------------------------------------------------------------
   每个角色有一个「身份」：
     P1 / P2 / P3 = 真人席位，用键盘手动移动 + 挥刀
     AI           = 由电脑自动寻敌、靠近、挥刀（原版行为）

   页面上可一键切换方案，也可点某个角色循环切换身份（切换时自动交换，
   保证 P1/P2/P3 各最多一个席位，不会出现两个玩家抢同一套键）。
   -------------------------------------------------------------------------- */
const CONTROL = {
  roles: ['P1', 'P2', 'P3', 'AI'],

  // 默认：香蕉 P1、苹果 P2、芒果 AI
  defaultAssign: { banana: 'P1', apple: 'P2', mango: 'AI' },

  // 一键方案（页面上按顺序生成按钮）
  presets: [
    { id: '2+1',  label: '2真人 + 1AI', assign: { banana: 'P1', apple: 'P2', mango: 'AI' } },
    { id: '1+2',  label: '1真人 + 2AI', assign: { banana: 'P1', apple: 'AI', mango: 'AI' } },
    { id: '3',    label: '3真人大乱斗', assign: { banana: 'P1', apple: 'P2', mango: 'P3' } },
    { id: 'auto', label: '全自动演示',  assign: { banana: 'AI', apple: 'AI', mango: 'AI' } }
  ],

  // 各席位键位：用 KeyboardEvent.code，数组里任意一个按下都算
  // 移动键可斜向组合（已做归一化，斜向不会比直线快）；攻击键支持按住连斩
  keys: {
    P1: {
      up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
      attack: ['Space', 'KeyF'],
      label: 'WASD 移动 · 空格 / F 挥刀'
    },
    P2: {
      up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
      attack: ['Enter', 'Numpad0'],
      label: '方向键移动 · Enter / 小键盘0 挥刀'
    },
    P3: {
      up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'],
      attack: ['KeyU', 'KeyO'],
      label: 'IJKL 移动 · U / O 挥刀'
    }
  },

  // 席位标识色（画布脚下指示环 + HUD 徽章）
  seatColor: { P1: '#3f8fd6', P2: '#e2588f', P3: '#3fa86a', AI: '#8a7a68' },
  seatText:  { P1: 'P1',     P2: 'P2',      P3: 'P3',      AI: 'AI' },

  // 辅助瞄准：真人角色没有左右输入时，自动把「朝向」转向最近的敌人。
  // 只改朝向，绝不代替玩家决定移动或出刀；设 false 则为纯手动朝向。
  autoFaceNearest: true,

  // 真人移动速度系数（1 = 与该角色原有 speed 完全一致）
  moveScale: 1.0
};
