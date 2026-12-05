/* ==========================================================================
   hcb-ir-editor · 关于
   ========================================================================== */

'use strict';

const APP_VERSION = '0.8.0';

const CHANGELOG = [
  {
    version: '0.8.0',
    date: '2026-12-06',
    items: [
      '数值输入框支持左右拖动：普通拖动以 10 为单位，按住 Ctrl 以 1 为单位；单击仍可输入，编号类字段保持文本框。',
      '小头像模式：bs.l = -10 时按 cha / pose / cloth 自动找 graph/{cha:02}{pose:02}{cloth:02}W 和 _F，映射表可用 avatar / avatar_sheet 覆盖。',
      'Agent CLI 新增 project init / import / chapter add / scene add / settings get / settings set / assets scan。',
      '补齐从零建项目、块字段和映射表文档；Agent kit 会一并打包项目设置模块。',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-04',
    items: [
      '关闭有未保存修改的项目时先询问：保存并退出 / 不保存 / 取消。',
      'BGM 改为右侧内联列表，可搜索、试听并查看时长。',
      '背景和差分改为缩略图选择器，映射表的 blur 也显式读写。',
      'wait 时长和 dia 字号改为下拉 + 输入框，候选值来自项目里实际出现过的数值。',
      '新增关于页：作者、RFVP 致谢和从 0.1.0 开始的更新日志。',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-04',
    items: [
      '预览改用 1280×720 设计分辨率，背景、立绘和 v3d 相机按实机几何对齐。',
      '修复 4 参 bs 的姿势切换、立绘站位和 z 缩放，连续对话不再丢动画。',
      '加入对话文字动画：normal 横向揭示，middle 淡出淡入，时长可在项目设置里调整。',
      '补齐 M1/M2/M3、文字动画、预览缩放等回归测试，并重写 README、skills 和剧情编辑指南。',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-03',
    items: [
      '预览加入 M2 时间轴和 M3 特效，支持缓动曲线、运动模糊与淡入淡出。',
      '完善黑屏/白屏、eyecatch、BGM 压音和粒子清场的行为。',
      '语音改为逐句串行播放，BGM 保持单实例，音频条目按归档精确解析。',
      '项目设置改为标签页布局，加入自定义选择器和实时预览参数。',
      '预览文字跟随窗口宽度缩放，ruby 注音描边更清晰。',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-11-26',
    items: [
      '加入浮动模拟预览、标题栏、气泡拖动和双击定位。',
      '黑屏/白屏会清空背景、立绘和 CG，避免颜色层下面残留画面。',
      '支持块注释切换、提示条动画和更紧凑的预览对话框。',
      '立绘表情表按原始格子合成，修正 L/U/S 变体标签。',
      '完成 v3d 相机和背景深度的第一轮实机核对。',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-26',
    items: [
      '预览接入 v3d 相机，背景和 CG 会随镜头深度缩放。',
      '立绘读取 HZC offset / pivot，按 PrimSetOP 和 z 计算位置。',
      '加入项目设置：舞台尺寸、锚点、立绘深度、背景/CG 深度。',
      '补上 zhongxiaye 专用映射表，角色编号和 bs 编号可以分开写。',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-25',
    items: [
      '立绘表情在预览中合成，切换块时使用双缓冲避免闪烁。',
      '支持 FVP 免封包资源目录，后台扫描不再阻塞编辑器。',
      '加入初始映射表、块快捷键、专注模式和浮动预览窗。',
      '修正说话人继承规则：dia 只在紧邻 cha 时使用该角色名。',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-24',
    items: [
      '建立三栏编辑器和块栈：章节 / 功能块 / 参数面板。',
      '支持 HCB 脚本导入导出、资源扫描和基础打包。',
      '加入撤销/重做、多选批量编辑、块右键菜单和快捷键。',
    ],
  },
];

let aboutModal = null;
let aboutKeyHandler = null;

function closeAboutDialog() {
  if (!aboutModal) return;
  aboutModal.remove();
  aboutModal = null;
  if (aboutKeyHandler) {
    document.removeEventListener('keydown', aboutKeyHandler, true);
    aboutKeyHandler = null;
  }
}

function openAboutDialog() {
  closeAboutDialog();
  if (typeof closeSelect === 'function') closeSelect(true);
  if (typeof closeMenu === 'function') closeMenu();
  if (typeof closePalette === 'function') closePalette();

  const overlay = el('div', 'modal');
  const scrim = el('div', 'modal__scrim');
  const panel = el('div', 'modal__panel about');
  overlay.appendChild(scrim);
  overlay.appendChild(panel);

  const log = CHANGELOG.map(
    (entry) =>
      '<section class="about-entry">' +
      '<div class="about-entry__head"><b>v' + esc(entry.version) + '</b><span>' + esc(entry.date) + '</span></div>' +
      '<ul>' + entry.items.map((item) => '<li>' + esc(item) + '</li>').join('') + '</ul>' +
      '</section>'
  ).join('');

  panel.innerHTML =
    '<div class="about__head"><b>关于 hcb-ir-editor</b>' +
    '<button class="btn-ghost btn-ghost--icon about__x" type="button" aria-label="关闭">' + icon('x', 'icon icon--14') + '</button></div>' +
    '<div class="about__body">' +
    '<section class="about__left">' +
    '<img class="about__icon" src="assets/app-icon.png" alt="">' +
    '<h2 class="about__name">hcb-ir-editor</h2>' +
    '<div class="about__version">v' + esc(APP_VERSION) + '</div>' +
    '<p class="about__desc">Galgame 剧情编辑器。按功能块编辑 FVP HCB 脚本，并在右侧实时模拟游戏画面。</p>' +
    '<div class="about__item"><span class="about__label">作者</span><p class="about__authors">@LifeCheckpoint <span>·</span> @Hermit</p></div>' +
    '<div class="about__item"><span class="about__label">致谢</span><p>感谢 <b>RFVP</b> 项目。FVP 的逆向分析、渲染模型和工具链是这里还原相机、立绘与背景的基础。</p></div>' +
    '</section>' +
    '<section class="about__log"><div class="about__log-head"><b>更新日志</b><span>从 0.1.0 到 ' + esc(APP_VERSION) + '</span></div>' +
    '<div class="about__log-list">' + log + '</div></section>' +
    '</div>' +
    '<div class="about__foot"><span class="about__foot-note">RFVP is licensed under MPL-2.0.</span>' +
    '<button class="btn-primary about__close" type="button">关闭</button></div>';

  const close = panel.querySelector('.about__close');
  panel.querySelector('.about__x').addEventListener('click', closeAboutDialog);
  close.addEventListener('click', closeAboutDialog);
  scrim.addEventListener('click', closeAboutDialog);

  aboutKeyHandler = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeAboutDialog();
    }
  };

  document.body.appendChild(overlay);
  document.addEventListener('keydown', aboutKeyHandler, true);
  aboutModal = overlay;
}
