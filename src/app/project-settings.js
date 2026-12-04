/* ==========================================================================
   hcb-ir-editor · 项目设置
   这些值属于项目文件，不属于编辑器偏好；旧项目没有 settings 时按默认值补。
   ========================================================================== */

'use strict';

const PROJECT_SETTINGS_DEFAULT = {
  // FVP 的 game_mode 8 是 1280×720；这一作的 HCB 头也是 8。
  // 舞台按游戏的设计分辨率建模，预览再由 CSS 放大到浮窗宽度，
  // 否则会把 1600×900 当成虚拟坐标系，整幅画面被缩放约 1.25 倍。
  stage: {
    width: 1280,
    height: 720,
    bottom: 0,
    // pos 的 l/m/r 是舞台中心 ±335，不是按 1600 宽度缩放出来的 ±335。
    anchors: { l: 305, m: 640, r: 975 },
  },
  depth: {
    sprite: 1000,
    background: 2000,
    backgroundFactor: 2050,
    cg: 2000,
  },
  image: {
    zoom: 100,
  },
  sprite: {
    height: 76,
    maxWidth: 36,
    focal: 1000,
    anchorY: 21,
    pivotX: 0,
    pivotY: 0,
  },
  preview: {
    easing: 'linear',
    motionBlur: 40,
    textDuration: 300,
  },
};

const EASING_VALUES = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'back-out', 'bounce'];

let projectSettingsState = normalizeProjectSettings(null);
let projectSettingsModal = null;
let projectSettingsKeyHandler = null;

function cloneProjectSettings(value) {
  return JSON.parse(JSON.stringify(value));
}

function settingsInt(value, min, max, fallback) {
  if (value === '' || value == null) return fallback;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function settingsNum(value, min, max, fallback) {
  if (value === '' || value == null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
}

function settingsEnum(value, allowed, fallback) {
  const v = String(value || '');
  return allowed.includes(v) ? v : fallback;
}

function normalizeProjectSettings(raw) {
  const D = PROJECT_SETTINGS_DEFAULT;
  const src = raw && typeof raw === 'object' ? raw : {};
  const stageSrc = src.stage && typeof src.stage === 'object' ? src.stage : {};
  const width = settingsInt(stageSrc.width, 320, 7680, D.stage.width);
  const height = settingsInt(stageSrc.height, 320, 7680, D.stage.height);
  const anchorsSrc = stageSrc.anchors && typeof stageSrc.anchors === 'object' ? stageSrc.anchors : {};
  const depthSrc = src.depth && typeof src.depth === 'object' ? src.depth : {};
  const spriteSrc = src.sprite && typeof src.sprite === 'object' ? src.sprite : {};
  // 0.6.0 之前有一版把 FVP 的 1280×720 设计分辨率误改成了 1600×900。
  // 只迁移“旧默认值”项目；用户手改过尺寸、锚点或深度时保持原样。
  const old1600Default =
    width === 1600 &&
    height === 900 &&
    Number(anchorsSrc.l) === 465 &&
    Number(anchorsSrc.m) === 800 &&
    Number(anchorsSrc.r) === 1135 &&
    Number(src.image && src.image.zoom) === 100 &&
    Number(depthSrc.background) === 2000 &&
    Number(depthSrc.cg) === 2000 &&
    (spriteSrc.anchorY == null || Number(spriteSrc.anchorY) === 21);
  const old1280Default =
    width === 1280 &&
    height === 720 &&
    ((src.image && Number(src.image.zoom) === 125) ||
      (spriteSrc.anchorY != null && Number(spriteSrc.anchorY) === 47.6));
  const stageWidth = old1600Default ? D.stage.width : width;
  const stageHeight = old1600Default ? D.stage.height : height;
  const legacyDepth =
    Number(depthSrc.background) === 1000 && Number(depthSrc.cg) === 1000;
  return {
    stage: {
      width: stageWidth,
      height: stageHeight,
      bottom: settingsInt(stageSrc.bottom, 0, stageHeight, D.stage.bottom),
      anchors: old1600Default
        ? { ...D.stage.anchors }
        : {
            l: settingsInt(anchorsSrc.l, 0, stageWidth, D.stage.anchors.l),
            m: settingsInt(anchorsSrc.m, 0, stageWidth, D.stage.anchors.m),
            r: settingsInt(anchorsSrc.r, 0, stageWidth, D.stage.anchors.r),
          },
    },
    depth: {
      sprite: settingsInt(depthSrc.sprite, 100, 10000, D.depth.sprite),
      background: legacyDepth ? D.depth.background : settingsInt(depthSrc.background, 100, 10000, D.depth.background),
      backgroundFactor: settingsInt(depthSrc.backgroundFactor, 100, 10000, D.depth.backgroundFactor),
      cg: legacyDepth ? D.depth.cg : settingsInt(depthSrc.cg, 100, 10000, D.depth.cg),
    },
    image: {
      zoom: old1600Default || old1280Default
        ? D.image.zoom
        : settingsNum(src.image && src.image.zoom, 50, 200, D.image.zoom),
    },
    sprite: {
      height: settingsNum(spriteSrc.height, 10, 200, D.sprite.height),
      maxWidth: settingsNum(spriteSrc.maxWidth, 5, 100, D.sprite.maxWidth),
      focal: settingsNum(spriteSrc.focal, 100, 10000, D.sprite.focal),
      anchorY: old1280Default || old1600Default
        ? D.sprite.anchorY
        : settingsNum(spriteSrc.anchorY, 0, 100, D.sprite.anchorY),
      pivotX: old1280Default || old1600Default
        ? D.sprite.pivotX
        : settingsNum(spriteSrc.pivotX, 0, 100, D.sprite.pivotX),
      pivotY: old1280Default || old1600Default
        ? D.sprite.pivotY
        : settingsNum(spriteSrc.pivotY, 0, 100, D.sprite.pivotY),
    },
    preview: {
      easing: settingsEnum(src.preview && src.preview.easing, EASING_VALUES, D.preview.easing),
      motionBlur: settingsInt(src.preview && src.preview.motionBlur, 0, 100, D.preview.motionBlur),
      textDuration: settingsInt(src.preview && src.preview.textDuration, 0, 3000, D.preview.textDuration),
    },
  };
}

function getProjectSettings() {
  return projectSettingsState;
}

function loadProjectSettings(raw) {
  projectSettingsState = normalizeProjectSettings(raw);
  return projectSettingsState;
}

function serializeProjectSettings() {
  return cloneProjectSettings(projectSettingsState);
}

function resetProjectSettings() {
  projectSettingsState = normalizeProjectSettings(null);
  return projectSettingsState;
}

function setProjectSettings(raw, opts) {
  projectSettingsState = normalizeProjectSettings(raw);
  if (!opts || !opts.silent) {
    if (window.PROJECT && typeof window.PROJECT.settingsChanged === 'function') {
      window.PROJECT.settingsChanged();
    } else {
      if (typeof invalidateStageCache === 'function') invalidateStageCache();
      if (typeof renderInspector === 'function') renderInspector();
      if (typeof renderPreview === 'function') renderPreview({ bulk: false });
    }
  }
  return projectSettingsState;
}

function closeProjectSettingsDialog() {
  if (!projectSettingsModal) return;
  if (projectSettingsKeyHandler) {
    document.removeEventListener('keydown', projectSettingsKeyHandler, true);
    projectSettingsKeyHandler = null;
  }
  projectSettingsModal.remove();
  projectSettingsModal = null;
}

function openProjectSettingsDialog() {
  closeProjectSettingsDialog();
  if (typeof closePalette === 'function') closePalette();

  const settings = getProjectSettings();
  const overlay = el('div', 'modal');
  const panel = el('div', 'modal__panel imp project-settings');
  const scrim = el('div', 'modal__scrim');
  overlay.appendChild(scrim);
  overlay.appendChild(panel);

  const head = el('div', 'imp__head');
  head.innerHTML =
    '<b>项目设置</b>' +
    '<button class="btn-ghost btn-ghost--icon imp__x" type="button" aria-label="关闭">' +
    icon('x', 'icon icon--14') +
    '</button>';
  panel.appendChild(head);

  const body = el('div', 'imp__body project-settings__body');
  panel.appendChild(body);

  const tabs = [
    ['stage', '舞台', '画布尺寸、站位与底部基线'],
    ['visual', '画面', '图层深度与背景缩放'],
    ['sprite', '立绘', '立绘兜底尺寸与锚点'],
    ['preview', '预览', '时间预览与动画行为'],
  ];
  const layout = el('div', 'project-settings__layout');
  const nav = el('nav', 'project-settings__nav');
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-label', '项目设置分类');
  const panels = {};
  const panelEls = {};
  const content = el('div', 'project-settings__content');
  tabs.forEach(([key, label, desc]) => {
    const navBtn = el('button', 'project-settings__tab', esc(label));
    navBtn.type = 'button';
    navBtn.setAttribute('role', 'tab');
    navBtn.dataset.tab = key;
    navBtn.setAttribute('aria-controls', 'settings-panel-' + key);
    nav.appendChild(navBtn);

    const pane = el('section', 'project-settings__panel');
    pane.id = 'settings-panel-' + key;
    pane.dataset.panel = key;
    pane.setAttribute('role', 'tabpanel');
    pane.hidden = true;
    const paneHead = el('div', 'project-settings__panel-head');
    paneHead.appendChild(el('h2', 'project-settings__panel-title', esc(label)));
    paneHead.appendChild(el('p', 'project-settings__panel-desc', esc(desc)));
    pane.appendChild(paneHead);
    const paneBody = el('div', 'project-settings__panel-body');
    pane.appendChild(paneBody);
    panels[key] = paneBody;
    panelEls[key] = { nav: navBtn, pane };
    content.appendChild(pane);
  });
  layout.appendChild(nav);
  layout.appendChild(content);
  body.appendChild(layout);

  function activateTab(key) {
    const active = panelEls[key] ? key : 'stage';
    Object.keys(panelEls).forEach((id) => {
      const on = id === active;
      panelEls[id].pane.hidden = !on;
      panelEls[id].nav.classList.toggle('is-active', on);
      panelEls[id].nav.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) activateTab(btn.dataset.tab);
  });
  overlay.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.project-settings__select')) closeAllSelects();
  });
  activateTab('stage');

  const inputs = {};
  const field = (key, value, opts) => {
    opts = opts || {};
    const wrap = el('div', 'project-settings__control');
    const input = el('input', 'control project-settings__input');
    input.type = 'number';
    input.step = opts.step == null ? '1' : String(opts.step);
    input.min = String(opts.min == null ? '' : opts.min);
    input.max = String(opts.max == null ? '' : opts.max);
    input.value = value;
    input.dataset.setting = key;
    input.addEventListener('input', clearSettingsError);
    wrap.appendChild(input);
    if (opts.unit) wrap.appendChild(el('span', 'unit', opts.unit));
    inputs[key] = input;
    return wrap;
  };
  const selectViews = {};
  const selectMenus = [];
  function closeAllSelects(exceptMenu) {
    selectMenus.forEach(({ menu, button }) => {
      if (menu === exceptMenu) return;
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    });
  }
  const selectField = (key, value, options) => {
    const wrap = el('div', 'project-settings__select');
    const native = document.createElement('select');
    native.className = 'project-settings__native';
    native.dataset.setting = key;
    native.tabIndex = -1;
    native.setAttribute('aria-hidden', 'true');
    const byValue = new Map(options);
    options.forEach(([val, label]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      native.appendChild(opt);
    });
    native.value = value;

    const button = el('button', 'project-settings__select-btn');
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const buttonLabel = el('span', 'project-settings__select-value', esc(byValue.get(value) || value));
    button.appendChild(buttonLabel);
    button.insertAdjacentHTML('beforeend', icon('chevron-down', 'icon icon--12'));

    const menu = el('div', 'project-settings__select-menu');
    menu.hidden = true;
    menu.setAttribute('role', 'listbox');
    const optButtons = [];
    options.forEach(([val, label]) => {
      const opt = el('button', 'project-settings__select-option');
      opt.type = 'button';
      opt.dataset.value = val;
      opt.setAttribute('role', 'option');
      opt.innerHTML =
        '<span>' + esc(label) + '</span>' +
        '<span class="project-settings__check">' + icon('check', 'icon icon--12') + '</span>';
      opt.addEventListener('click', () => {
        setValue(val, true);
        closeMenu(true);
      });
      menu.appendChild(opt);
      optButtons.push(opt);
    });

    function setValue(next, emit) {
      const v = byValue.has(next) ? next : options[0][0];
      native.value = v;
      buttonLabel.textContent = byValue.get(v) || v;
      optButtons.forEach((opt) => {
        const on = opt.dataset.value === v;
        opt.classList.toggle('is-selected', on);
        opt.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (emit) {
        native.dispatchEvent(new Event('change', { bubbles: true }));
        clearSettingsError();
      }
    }

    function openMenu() {
      closeAllSelects(menu);
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      const selected = optButtons.find((opt) => opt.dataset.value === native.value);
      (selected || optButtons[0]).focus();
    }
    function closeMenu(restoreFocus) {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (restoreFocus) button.focus();
    }

    button.addEventListener('click', () => {
      if (menu.hidden) openMenu();
      else closeMenu(false);
    });
    button.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        openMenu();
      } else if (e.key === 'Escape' && !menu.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    });
    menu.addEventListener('keydown', (e) => {
      const at = optButtons.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next = (at + step + optButtons.length) % optButtons.length;
        optButtons[next].focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (at >= 0) {
          setValue(optButtons[at].dataset.value, true);
          closeMenu(true);
        }
      }
    });

    wrap.appendChild(button);
    wrap.appendChild(menu);
    wrap.appendChild(native);
    selectMenus.push({ menu, button });
    inputs[key] = native;
    selectViews[key] = { setValue, sync: () => setValue(native.value, false) };
    setValue(value, false);
    return wrap;
  };
  const row = (label, controls) => {
    const line = el('div', 'project-settings__row');
    line.appendChild(el('span', 'project-settings__label', esc(label)));
    const ctl = el('div', 'project-settings__controls');
    (Array.isArray(controls) ? controls : [controls]).forEach((node) => ctl.appendChild(node));
    line.appendChild(ctl);
    return line;
  };
  const group = (title, tab) => {
    const section = el('section', 'project-settings__group');
    section.appendChild(el('div', 'project-settings__title', esc(title)));
    (panels[tab] || panels.stage).appendChild(section);
    return section;
  };
  const anchorField = (label, key, value) => {
    const wrap = el('label', 'project-settings__anchor');
    wrap.appendChild(el('span', 'project-settings__anchor-label', esc(label)));
    wrap.appendChild(field(key, value, { min: 0, max: settings.stage.width, unit: 'px' }));
    return wrap;
  };

  const stageGroup = group('画布', 'stage');
  const sizeRow = el('div', 'project-settings__pair');
  sizeRow.appendChild(field('stage.width', settings.stage.width, { min: 320, max: 7680, unit: 'px' }));
  sizeRow.appendChild(el('span', 'project-settings__times', '×'));
  sizeRow.appendChild(field('stage.height', settings.stage.height, { min: 320, max: 7680, unit: 'px' }));
  stageGroup.appendChild(row('虚拟分辨率', sizeRow));

  const anchorRow = el('div', 'project-settings__anchors');
  anchorRow.appendChild(anchorField('左', 'stage.l', settings.stage.anchors.l));
  anchorRow.appendChild(anchorField('中', 'stage.m', settings.stage.anchors.m));
  anchorRow.appendChild(anchorField('右', 'stage.r', settings.stage.anchors.r));
  stageGroup.appendChild(row('站位锚点', anchorRow));

  stageGroup.appendChild(
    row('底部基线', field('stage.bottom', settings.stage.bottom, { min: 0, max: settings.stage.height, unit: 'px' }))
  );

  const depthGroup = group('深度', 'visual');
  depthGroup.appendChild(row('立绘默认 z', field('depth.sprite', settings.depth.sprite, { min: 100, max: 10000 })));
  depthGroup.appendChild(row('背景 z', field('depth.background', settings.depth.background, { min: 100, max: 10000 })));
  depthGroup.appendChild(
    row('背景投影系数', field('depth.backgroundFactor', settings.depth.backgroundFactor, { min: 100, max: 10000 }))
  );
  depthGroup.appendChild(row('CG z', field('depth.cg', settings.depth.cg, { min: 100, max: 10000 })));
  depthGroup.appendChild(row('背景缩放', field('image.zoom', settings.image.zoom, { min: 50, max: 200, step: 0.1, unit: '%' })));

  const spriteGroup = group('立绘布局', 'sprite');
  spriteGroup.appendChild(
    row('兜底高度', field('sprite.height', settings.sprite.height, { min: 10, max: 200, step: 0.1, unit: '%' }))
  );
  spriteGroup.appendChild(
    row('兜底最大宽度', field('sprite.maxWidth', settings.sprite.maxWidth, { min: 5, max: 100, step: 0.1, unit: '%' }))
  );
  spriteGroup.appendChild(
    row('焦距', field('sprite.focal', settings.sprite.focal, { min: 100, max: 10000, unit: 'px' }))
  );
  spriteGroup.appendChild(
    row('纵向锚点', field('sprite.anchorY', settings.sprite.anchorY, { min: 0, max: 100, step: 0.1, unit: '%' }))
  );
  const pivotRow = el('div', 'project-settings__pair');
  pivotRow.appendChild(field('sprite.pivotX', settings.sprite.pivotX, { min: 0, max: 100, step: 0.1, unit: '%' }));
  pivotRow.appendChild(el('span', 'project-settings__times', '/'));
  pivotRow.appendChild(field('sprite.pivotY', settings.sprite.pivotY, { min: 0, max: 100, step: 0.1, unit: '%' }));
  spriteGroup.appendChild(row('图内锚点', pivotRow));

  const previewGroup = group('动画', 'preview');
  previewGroup.appendChild(
    row(
      '缓动曲线',
      selectField('preview.easing', settings.preview.easing, [
        ['linear', '线性'],
        ['ease-in', '缓入（加速）'],
        ['ease-out', '缓出（减速）'],
        ['ease-in-out', '缓入缓出'],
        ['back-out', '回弹'],
        ['bounce', '弹跳'],
      ])
    )
  );
  previewGroup.appendChild(
    row('运动模糊', field('preview.motionBlur', settings.preview.motionBlur, { min: 0, max: 100, step: 1, unit: '%' }))
  );
  previewGroup.appendChild(
    row('文字动画时长', field('preview.textDuration', settings.preview.textDuration, { min: 0, max: 3000, step: 50, unit: 'ms' }))
  );

  const error = el('div', 'project-settings__error');
  error.hidden = true;
  body.appendChild(error);

  const foot = el('div', 'imp__foot project-settings__foot');
  const reset = el('button', 'btn-ghost project-settings__reset', '恢复默认');
  reset.type = 'button';
  const cancel = el('button', 'btn-ghost', '取消');
  cancel.type = 'button';
  const apply = el('button', 'btn-primary', '应用');
  apply.type = 'button';
  foot.appendChild(reset);
  foot.appendChild(cancel);
  foot.appendChild(apply);
  panel.appendChild(foot);

  function clearSettingsError() {
    error.hidden = true;
    error.textContent = '';
    panel.querySelectorAll('.is-invalid').forEach((n) => n.classList.remove('is-invalid'));
  }

  function readNumber(key, label, min, max, integer) {
    const input = inputs[key];
    const raw = String(input.value == null ? '' : input.value).trim();
    const value = Number(raw);
    const ok =
      raw !== '' &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max &&
      (!integer || Number.isInteger(value));
    if (!ok) {
      input.classList.add('is-invalid');
      error.hidden = false;
      error.textContent = error.textContent || label + ' 不是有效数值';
    }
    return ok ? value : null;
  }

  function fill(settingsValue) {
    clearSettingsError();
    inputs['stage.width'].value = settingsValue.stage.width;
    inputs['stage.height'].value = settingsValue.stage.height;
    inputs['stage.bottom'].value = settingsValue.stage.bottom;
    inputs['stage.l'].value = settingsValue.stage.anchors.l;
    inputs['stage.m'].value = settingsValue.stage.anchors.m;
    inputs['stage.r'].value = settingsValue.stage.anchors.r;
    inputs['depth.sprite'].value = settingsValue.depth.sprite;
    inputs['depth.background'].value = settingsValue.depth.background;
    inputs['depth.backgroundFactor'].value = settingsValue.depth.backgroundFactor;
    inputs['depth.cg'].value = settingsValue.depth.cg;
    inputs['image.zoom'].value = settingsValue.image.zoom;
    inputs['sprite.height'].value = settingsValue.sprite.height;
    inputs['sprite.maxWidth'].value = settingsValue.sprite.maxWidth;
    inputs['sprite.focal'].value = settingsValue.sprite.focal;
    inputs['sprite.anchorY'].value = settingsValue.sprite.anchorY;
    inputs['sprite.pivotX'].value = settingsValue.sprite.pivotX;
    inputs['sprite.pivotY'].value = settingsValue.sprite.pivotY;
    inputs['preview.easing'].value = settingsValue.preview.easing;
    inputs['preview.motionBlur'].value = settingsValue.preview.motionBlur;
    inputs['preview.textDuration'].value = settingsValue.preview.textDuration;
    Object.keys(selectViews).forEach((key) => selectViews[key].sync());
  }

  function applySettings() {
    clearSettingsError();
    const width = readNumber('stage.width', '宽度', 320, 7680, true);
    const height = readNumber('stage.height', '高度', 320, 7680, true);
    if (width == null || height == null) return;
    const bottom = readNumber('stage.bottom', '底部基线', 0, height, true);
    const left = readNumber('stage.l', '左锚点', 0, width, true);
    const middle = readNumber('stage.m', '中锚点', 0, width, true);
    const right = readNumber('stage.r', '右锚点', 0, width, true);
    const spriteZ = readNumber('depth.sprite', '立绘 z', 100, 10000, true);
    const backgroundZ = readNumber('depth.background', '背景 z', 100, 10000, true);
    const backgroundFactor = readNumber('depth.backgroundFactor', '背景投影系数', 100, 10000, true);
    const cgZ = readNumber('depth.cg', 'CG z', 100, 10000, true);
    const imageZoom = readNumber('image.zoom', '背景缩放', 50, 200, false);
    const spriteHeight = readNumber('sprite.height', '立绘高度', 10, 200, false);
    const spriteMaxWidth = readNumber('sprite.maxWidth', '立绘最大宽度', 5, 100, false);
    const spriteFocal = readNumber('sprite.focal', '焦距', 100, 10000, false);
    const spriteAnchorY = readNumber('sprite.anchorY', '纵向锚点', 0, 100, false);
    const spritePivotX = readNumber('sprite.pivotX', '图内锚点 X', 0, 100, false);
    const spritePivotY = readNumber('sprite.pivotY', '图内锚点 Y', 0, 100, false);
    const previewEasing = inputs['preview.easing'].value;
    const previewMotionBlur = readNumber('preview.motionBlur', '运动模糊', 0, 100, true);
    const previewTextDuration = readNumber('preview.textDuration', '文字动画时长', 0, 3000, false);
    if (
      bottom == null ||
      left == null ||
      middle == null ||
      right == null ||
      spriteZ == null ||
      backgroundZ == null ||
      backgroundFactor == null ||
      cgZ == null ||
      imageZoom == null ||
      spriteHeight == null ||
      spriteMaxWidth == null ||
      spriteFocal == null ||
      spriteAnchorY == null ||
      spritePivotX == null ||
      spritePivotY == null ||
      previewMotionBlur == null ||
      previewTextDuration == null
    ) {
      return;
    }
    const next = normalizeProjectSettings({
      stage: { width, height, bottom, anchors: { l: left, m: middle, r: right } },
      depth: { sprite: spriteZ, background: backgroundZ, backgroundFactor, cg: cgZ },
      image: { zoom: imageZoom },
      sprite: {
        height: spriteHeight,
        maxWidth: spriteMaxWidth,
        focal: spriteFocal,
        anchorY: spriteAnchorY,
        pivotX: spritePivotX,
        pivotY: spritePivotY,
      },
      preview: { easing: previewEasing, motionBlur: previewMotionBlur, textDuration: previewTextDuration },
    });
    if (JSON.stringify(next) !== JSON.stringify(getProjectSettings())) setProjectSettings(next);
    closeProjectSettingsDialog();
  }

  head.querySelector('.imp__x').addEventListener('click', closeProjectSettingsDialog);
  scrim.addEventListener('click', closeProjectSettingsDialog);
  cancel.addEventListener('click', closeProjectSettingsDialog);
  apply.addEventListener('click', applySettings);
  reset.addEventListener('click', () => fill(normalizeProjectSettings(null)));

  projectSettingsKeyHandler = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeProjectSettingsDialog();
    } else if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('input')) {
      e.preventDefault();
      applySettings();
    }
  };
  document.addEventListener('keydown', projectSettingsKeyHandler, true);

  document.body.appendChild(overlay);
  projectSettingsModal = overlay;
  requestAnimationFrame(() => inputs['stage.width'].focus());
}

/* 菜单里的快捷键。对话框打开时由上面的 key handler 处理 Esc/Enter。 */
document.addEventListener(
  'keydown',
  (e) => {
    if (e.ctrlKey && e.altKey && (e.key === ',' || e.code === 'Comma')) {
      e.preventDefault();
      openProjectSettingsDialog();
    }
  },
  true
);

window.PROJECT_SETTINGS = {
  defaults: () => cloneProjectSettings(PROJECT_SETTINGS_DEFAULT),
  normalize: normalizeProjectSettings,
  get: getProjectSettings,
  load: loadProjectSettings,
  reset: resetProjectSettings,
  serialize: serializeProjectSettings,
  set: setProjectSettings,
  open: openProjectSettingsDialog,
  close: closeProjectSettingsDialog,
};
