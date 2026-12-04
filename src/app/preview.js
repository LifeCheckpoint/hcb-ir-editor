/* ==========================================================================
   hcb-ir-editor · 模拟预览浮窗
   16:9 浮窗，可拖动、缩放、最小化成圆形按钮；点击画面跳到下一个功能块。
   ========================================================================== */

'use strict';

let previewEl = null;
let previewStage = null;
let previewPending = null;
let previewEmpty = null;
let previewBody = null;
let previewAudioBtn = null;
let previewNextBtn = null;
let previewMinBtn = null;
let previewResize = null;
let previewBubble = null;

let previewWidth = 480;
let previewLeft = 0;
let previewTop = 64;
let previewMin = false;
let previewRestore = null;
let previewAnimTimer = null;
let previewBlockId = null;
let previewRenderToken = 0;

let previewDrag = null;
let previewResizing = null;
let previewBubbleDrag = null;
let previewBubbleMoved = false;

const PREVIEW_UI_KEY = 'hcb-ir-editor.preview-ui.v1';

function previewUiNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function loadPreviewUi() {
  try {
    const raw = localStorage.getItem(PREVIEW_UI_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return null;
    const restore = saved.restore && typeof saved.restore === 'object'
      ? {
          right: previewUiNumber(saved.restore.right, 0),
          top: previewUiNumber(saved.restore.top, 0),
          width: previewUiNumber(saved.restore.width, 0),
        }
      : null;
    return {
      left: previewUiNumber(saved.left, 0),
      top: previewUiNumber(saved.top, 0),
      width: previewUiNumber(saved.width, 0),
      min: !!saved.min,
      restore,
    };
  } catch (_) {
    return null;
  }
}

function savePreviewUi() {
  if (!previewEl) return;
  try {
    localStorage.setItem(
      PREVIEW_UI_KEY,
      JSON.stringify({
        left: previewLeft,
        top: previewTop,
        width: previewWidth,
        min: previewMin,
        restore: previewRestore,
      })
    );
  } catch (_) {
    /* localStorage 不可用时只影响记忆，不影响预览 */
  }
}

let bgmAudio = null;
let bgmKey = '';
let bgmPaused = false;
let bgmToken = 0;
let bgmPlays = 0;
let bgmCreates = 0;
let bgmPath = '';
let bgmDuck = false;
const bgmUrls = new Map();
const sfxUrls = new Map();
const sfxAudios = [];
let voiceAudio = null;
let voiceToken = 0;
let lastSfxBlock = '';
let lastSfxInfo = null;

function audioEntry(kind, no) {
  if (no == null || no === '') return null;
  if (!window.MAPPING || !window.MAPPING.has() || !window.RES || window.RES.mode() !== 'scan') return null;
  const file = kind === 'voice' ? window.MAPPING.voiceFile(no) : window.MAPPING.audioFile(kind, no);
  if (!file) return null;
  // 不能走 RES.find(file)：001 在 bgm.bin / se.bin 里同名，
  // RES.find 按归档顺序找会先把 SE 解析成 BGM。
  const archive = kind === 'voice' ? 'voice.bin' : kind === 'se' ? 'se.bin' : 'bgm.bin';
  const entry = window.RES.entries(archive).find((e) => e.name === file);
  if (!entry) return null;
  return entry;
}

function audioUrl(entry) {
  const key = (entry.path || '') + ':' + entry.offset + ':' + entry.size;
  if (sfxUrls.has(key)) return sfxUrls.get(key);
  if (!window.shell || !window.shell.loadAudio) return Promise.resolve(null);
  const p = window.shell
    .loadAudio({ file: entry.path, off: entry.offset, size: entry.size })
    .then((res) => {
      if (!res || !res.bytes) return null;
      const mime = res.magic === 'RIFF' ? 'audio/wav' : res.magic === 'ID3' ? 'audio/mpeg' : 'audio/ogg';
      return URL.createObjectURL(new Blob([res.bytes], { type: mime }));
    })
    .catch(() => null);
  sfxUrls.set(key, p);
  return p;
}

function playSfx(kind, no) {
  const hit = audioEntry(kind, no);
  if (!hit) return;
  lastSfxInfo = { kind, no: String(no), path: hit.path || '', name: hit.name || '' };
  audioUrl(hit).then((url) => {
    if (!url) return;
    const audio = new Audio(url);
    audio.volume = 0.82;
    sfxAudios.push(audio);
    while (sfxAudios.length > 8) {
      const old = sfxAudios.shift();
      try {
        old.pause();
      } catch (_) {}
    }
    audio.play().catch(() => {});
  });
}

function stopVoice() {
  voiceToken += 1;
  if (voiceAudio) {
    try {
      voiceAudio.pause();
      voiceAudio.src = '';
    } catch (_) {}
    voiceAudio = null;
  }
}

function playVoice(no) {
  // 任何时候只保留一句语音：切到新块先停旧语音，再异步加载新语音。
  stopVoice();
  const hit = audioEntry('voice', no);
  if (!hit) return;
  const token = voiceToken;
  audioUrl(hit).then((url) => {
    if (token !== voiceToken || !url) return;
    const audio = new Audio(url);
    audio.volume = 0.9;
    voiceAudio = audio;
    audio.addEventListener('ended', () => {
      if (voiceAudio === audio) voiceAudio = null;
    }, { once: true });
    audio.play().catch(() => {
      if (voiceAudio === audio) voiceAudio = null;
    });
  });
}

function playBlockAudio(block) {
  if (!block) return;
  // 只有切到新的语音块才停旧语音；普通对话/SE 不打断当前语音。
  if (block.type === 'se' && block.data && block.data.no !== '' && block.data.no != null && block.data.mode !== 'end') {
    playSfx('se', block.data.no);
  } else if (block.type === 'cha' && block.data && block.data.voice !== '' && block.data.voice != null) {
    playVoice(block.data.voice);
  }
}

function previewClamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

/* Keep the floating preview below the main titlebar so its drag region
   cannot overlap the app's -webkit-app-region: drag strip. */
function previewTopMin() {
  const bar = document.querySelector('.titlebar');
  const bottom = bar ? Math.ceil(bar.getBoundingClientRect().bottom) : 0;
  return Math.min(Math.max(8, bottom + 4), Math.max(8, window.innerHeight - 56));
}

function previewMaxWidth() {
  return Math.max(320, Math.min(920, Math.floor((window.innerHeight - 110) * (16 / 9)), window.innerWidth - 24));
}

function applyPreviewGeometry() {
  if (!previewEl || previewMin) return;
  previewEl.style.width = previewWidth + 'px';
  previewEl.style.left = previewLeft + 'px';
  previewEl.style.top = previewTop + 'px';
  previewEl.style.height = '';
}

function animatePreviewLayout() {
  if (!previewEl) return;
  previewEl.classList.add('is-animating');
  void previewEl.offsetWidth;
  clearTimeout(previewAnimTimer);
  previewAnimTimer = setTimeout(() => previewEl.classList.remove('is-animating'), 220);
}

function setPreviewMinimized(min) {
  if (!previewEl || min === previewMin) return;
  if (min) {
    previewRestore = { right: previewLeft + previewWidth, top: previewTop, width: previewWidth };
    previewMin = true;
    previewEl.classList.add('is-min');
    animatePreviewLayout();
    const right = previewClamp(previewRestore.right, 56, Math.max(56, window.innerWidth - 8));
    previewLeft = previewClamp(right - 48, 8, Math.max(8, window.innerWidth - 56));
    previewTop = previewClamp(previewRestore.top, previewTopMin(), Math.max(8, window.innerHeight - 56));
    previewEl.style.left = previewLeft + 'px';
    previewEl.style.top = previewTop + 'px';
    previewEl.style.width = '48px';
    previewEl.style.height = '48px';
  } else {
    previewMin = false;
    previewEl.classList.remove('is-min');
    animatePreviewLayout();
    if (previewRestore) {
      previewWidth = previewClamp(previewRestore.width, 320, previewMaxWidth());
      const right = previewClamp(previewRestore.right, previewWidth + 8, Math.max(previewWidth + 8, window.innerWidth - 8));
      previewLeft = previewClamp(right - previewWidth, 8, Math.max(8, window.innerWidth - previewWidth - 8));
      previewTop = previewClamp(previewRestore.top, previewTopMin(), Math.max(8, window.innerHeight - 60));
    }
    applyPreviewGeometry();
  }
  savePreviewUi();
}

function nextPreviewBlock() {
  if (!previewBlockId) return;
  const all = [];
  (CHAPTERS || []).forEach((ch) =>
    (ch.scenes || []).forEach((sc) =>
      flatten(sc.blocks).forEach((b) => {
        if (!isFocusActive() || isFocusType(b.type)) all.push(b);
      })
    )
  );
  const at = all.findIndex((b) => b.id === previewBlockId);
  if (at < 0 || at + 1 >= all.length) return;
  const next = all[at + 1];
  const hit = listOfBlock(next.id);
  if (!hit) return;
  state.chapterId = hit.chapter.id;
  selectBlock(next.id);
}

function initPreview() {
  if (previewEl) return;
  previewEl = el('div', 'preview');
  previewEl.id = 'preview';
  previewEl.setAttribute('role', 'region');
  previewEl.setAttribute('aria-label', '模拟预览');

  const bar = el('div', 'preview__bar');
  bar.appendChild(el('span', 'preview__title', '模拟预览'));
  const actions = el('div', 'preview__actions');
  previewAudioBtn = el('button', 'preview__btn');
  previewAudioBtn.type = 'button';
  previewAudioBtn.disabled = true;
  previewAudioBtn.title = '没有可播放的 BGM';
  previewAudioBtn.setAttribute('aria-label', '暂停 BGM');
  previewAudioBtn.dataset.previewAudio = '';
  previewAudioBtn.innerHTML = icon('pause', 'icon icon--12');
  previewNextBtn = el('button', 'preview__btn');
  previewNextBtn.type = 'button';
  previewNextBtn.title = '下一个功能块';
  previewNextBtn.setAttribute('aria-label', '下一个功能块');
  previewNextBtn.dataset.previewNext = '';
  previewNextBtn.innerHTML = icon('chevron-right', 'icon icon--12');
  previewMinBtn = el('button', 'preview__btn');
  previewMinBtn.type = 'button';
  previewMinBtn.title = '缩小预览';
  previewMinBtn.setAttribute('aria-label', '缩小预览');
  previewMinBtn.dataset.previewMin = '';
  previewMinBtn.innerHTML = icon('chevron-down', 'icon icon--12');
  actions.appendChild(previewAudioBtn);
  actions.appendChild(previewNextBtn);
  actions.appendChild(previewMinBtn);
  bar.appendChild(actions);
  previewEl.appendChild(bar);

  previewBody = el('div', 'preview__body');
  previewBody.title = '点击跳到下一个功能块';
  previewBody.dataset.previewBody = '';
  previewStage = el('div', 'preview__stage');
  previewPending = el('div', 'preview__pending');
  previewEmpty = el('div', 'preview__empty', '选择一个功能块');
  previewBody.appendChild(previewStage);
  previewBody.appendChild(previewPending);
  previewBody.appendChild(previewEmpty);
  previewEl.appendChild(previewBody);

  previewResize = el('div', 'preview__resize');
  previewResize.title = '拖动调整大小';
  previewResize.dataset.previewResize = '';
  previewEl.appendChild(previewResize);

  previewBubble = el('button', 'preview__bubble');
  previewBubble.type = 'button';
  previewBubble.title = '展开模拟预览';
  previewBubble.setAttribute('aria-label', '展开模拟预览');
  previewBubble.dataset.previewBubble = '';
  previewBubble.innerHTML = icon('eye', 'icon icon--16');
  previewEl.appendChild(previewBubble);

  const savedUi = loadPreviewUi();
  const fallbackWidth = previewClamp(Math.round(window.innerWidth * 0.32), 360, 520);
  previewWidth = previewClamp(savedUi && savedUi.width > 0 ? savedUi.width : fallbackWidth, 320, previewMaxWidth());
  previewLeft = previewClamp(
    savedUi ? savedUi.left : Math.max(8, window.innerWidth - previewWidth - 24),
    8,
    Math.max(8, window.innerWidth - previewWidth - 8)
  );
  previewTop = previewClamp(savedUi ? savedUi.top : 64, previewTopMin(), Math.max(8, window.innerHeight - 60));
  if (savedUi && savedUi.min) {
    previewRestore =
      savedUi.restore && savedUi.restore.width > 0 && savedUi.restore.right > 0
        ? savedUi.restore
        : { right: previewLeft + 48, top: previewTop, width: previewWidth };
    previewMin = true;
    previewEl.classList.add('is-min');
    previewLeft = previewClamp(previewLeft, 8, Math.max(8, window.innerWidth - 56));
    previewTop = previewClamp(previewTop, previewTopMin(), Math.max(8, window.innerHeight - 56));
    previewEl.style.left = previewLeft + 'px';
    previewEl.style.top = previewTop + 'px';
    previewEl.style.width = '48px';
    previewEl.style.height = '48px';
  } else {
    applyPreviewGeometry();
  }
  document.body.appendChild(previewEl);

  previewMinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPreviewMinimized(true);
  });
  previewBubble.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    setPreviewMinimized(false);
  });
  previewBubble.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !previewMin) return;
    previewBubbleDrag = { x: e.clientX, y: e.clientY, left: previewLeft, top: previewTop, moved: false };
    previewBubbleMoved = false;
    previewBubble.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  previewBubble.addEventListener('pointermove', (e) => {
    if (!previewBubbleDrag) return;
    const dx = e.clientX - previewBubbleDrag.x;
    const dy = e.clientY - previewBubbleDrag.y;
    if (!previewBubbleDrag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    previewBubbleDrag.moved = true;
    previewLeft = previewClamp(previewBubbleDrag.left + dx, 8, Math.max(8, window.innerWidth - 56));
    previewTop = previewClamp(previewBubbleDrag.top + dy, previewTopMin(), Math.max(8, window.innerHeight - 56));
    previewEl.style.left = previewLeft + 'px';
    previewEl.style.top = previewTop + 'px';
    if (previewRestore) {
      previewRestore.right = previewLeft + 48;
      previewRestore.top = previewTop;
    }
  });
  previewBubble.addEventListener('pointerup', () => {
    if (!previewBubbleDrag) return;
    const moved = previewBubbleDrag.moved;
    previewBubbleDrag = null;
    if (moved) {
      previewBubbleMoved = true;
      setTimeout(() => { previewBubbleMoved = false; }, 250);
    } else {
      setPreviewMinimized(false);
    }
    savePreviewUi();
  });
  previewBubble.addEventListener('click', () => {
    if (previewBubbleMoved) {
      previewBubbleMoved = false;
      return;
    }
    setPreviewMinimized(false);
  });
  previewBubble.addEventListener('pointercancel', () => {
    previewBubbleDrag = null;
  });
  previewAudioBtn.addEventListener('click', () => {
    if (!bgmAudio) return;
    bgmPaused = !bgmPaused;
    if (bgmPaused) bgmAudio.pause();
    else bgmAudio.play().catch(() => {});
    updateAudioButton(true);
  });

  previewBody.addEventListener('click', nextPreviewBlock);
  previewNextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    nextPreviewBlock();
  });

  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button') || previewMin) return;
    previewDrag = { x: e.clientX, y: e.clientY, left: previewLeft, top: previewTop };
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('is-dragging');
    e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => {
    if (!previewDrag) return;
    previewLeft = previewClamp(previewDrag.left + e.clientX - previewDrag.x, 8, Math.max(8, window.innerWidth - previewWidth - 8));
    previewTop = previewClamp(previewDrag.top + e.clientY - previewDrag.y, previewTopMin(), Math.max(8, window.innerHeight - 48));
    previewEl.style.left = previewLeft + 'px';
    previewEl.style.top = previewTop + 'px';
  });
  const endDrag = () => {
    previewDrag = null;
    bar.classList.remove('is-dragging');
    savePreviewUi();
  };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', endDrag);
  bar.addEventListener('dblclick', (e) => {
    if (e.target.closest('button') || previewMin) return;
    e.preventDefault();
    setPreviewMinimized(true);
  });

  previewResize.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || previewMin) return;
    previewResizing = { x: e.clientX, width: previewWidth };
    previewResize.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  });
  previewResize.addEventListener('pointermove', (e) => {
    if (!previewResizing) return;
    const max = Math.max(320, Math.min(920, Math.floor((window.innerHeight - 110) * (16 / 9)), window.innerWidth - 16));
    previewWidth = previewClamp(previewResizing.width + e.clientX - previewResizing.x, 320, max);
    previewLeft = previewClamp(previewLeft, 8, Math.max(8, window.innerWidth - previewWidth - 8));
    previewEl.style.width = previewWidth + 'px';
    previewEl.style.left = previewLeft + 'px';
  });
  const endResize = () => {
    previewResizing = null;
    savePreviewUi();
  };
  previewResize.addEventListener('pointerup', endResize);
  previewResize.addEventListener('pointercancel', endResize);

  window.addEventListener('resize', () => {
    if (!previewEl || previewMin) return;
    previewWidth = previewClamp(previewWidth, 320, previewMaxWidth());
    previewLeft = previewClamp(previewLeft, 8, Math.max(8, window.innerWidth - previewWidth - 8));
    previewTop = previewClamp(previewTop, previewTopMin(), Math.max(8, window.innerHeight - 60));
    applyPreviewGeometry();
    savePreviewUi();
  });

  updateAudioButton(false);
}

function updateAudioButton(hasBgm) {
  if (!previewAudioBtn) return;
  previewAudioBtn.disabled = !hasBgm;
  previewAudioBtn.innerHTML = icon(bgmPaused ? 'play' : 'pause', 'icon icon--12');
  previewAudioBtn.title = !hasBgm ? '没有可播放的 BGM' : bgmPaused ? '继续 BGM' : '暂停 BGM';
  previewAudioBtn.setAttribute('aria-label', previewAudioBtn.title);
  previewAudioBtn.classList.toggle('is-on', !!hasBgm && !bgmPaused);
}

function stopBgm() {
  bgmToken += 1;
  if (bgmAudio) {
    try {
      bgmAudio.pause();
      bgmAudio.src = '';
    } catch (_) {
      /* ignored */
    }
    bgmAudio = null;
  }
  bgmKey = '';
  bgmPath = '';
}

function setBgmDuck(on) {
  bgmDuck = !!on;
  if (bgmAudio) bgmAudio.volume = bgmDuck ? 0.18 : 0.55;
}

function textAnimationDuration() {
  const settings = window.PROJECT_SETTINGS && window.PROJECT_SETTINGS.get();
  const n = Number(settings && settings.preview && settings.preview.textDuration);
  return Number.isFinite(n) ? Math.max(0, Math.min(3000, n)) : 300;
}

function bgmEntry(no) {
  if (no == null || no === '') return null;
  if (!window.MAPPING || !window.MAPPING.has() || !window.RES || window.RES.mode() !== 'scan') return null;
  const file = window.MAPPING.audioFile('bgm', no);
  if (!file) return null;
  // 同 audioEntry：BGM 必须限定在 bgm.bin，不能先命中 se.bin 的同名 001。
  const entry = window.RES.entries('bgm.bin').find((e) => e.name === file);
  if (!entry) return null;
  return { entry: entry };
}

function bgmUrl(entry) {
  const key = (entry.path || '') + ':' + entry.offset + ':' + entry.size;
  if (bgmUrls.has(key)) return bgmUrls.get(key);
  if (!window.shell || !window.shell.loadAudio) return Promise.resolve(null);
  const p = window.shell
    .loadAudio({ file: entry.path, off: entry.offset, size: entry.size })
    .then((res) => {
      if (!res || !res.bytes) return null;
      const mime = res.magic === 'RIFF' ? 'audio/wav' : res.magic === 'ID3' ? 'audio/mpeg' : 'audio/ogg';
      return URL.createObjectURL(new Blob([res.bytes], { type: mime }));
    })
    .catch(() => null);
  bgmUrls.set(key, p);
  return p;
}

function syncBgm(no) {
  const hit = bgmEntry(no);
  if (!hit) {
    stopBgm();
    updateAudioButton(false);
    return;
  }
  const entry = hit.entry;
  // 用 BGM 编号做逻辑键：同一首 BGM 即使重新解析出同一个文件，
  // 也不能因为多次 render 重新 new Audio 叠一层。
  const key = 'bgm:' + String(no);
  if (key === bgmKey) {
    updateAudioButton(true);
    return;
  }
  stopBgm();
  bgmKey = key;
  bgmPath = entry.path || '';
  const token = bgmToken;
  updateAudioButton(true);
  bgmUrl(entry).then((url) => {
    if (token !== bgmToken) return;
    if (!url) {
      bgmKey = '';
      updateAudioButton(false);
      return;
    }
    const audio = new Audio(url);
    bgmCreates += 1;
    audio.loop = true;
    audio.volume = bgmDuck ? 0.18 : 0.55;
    bgmAudio = audio;
    if (!bgmPaused) {
      bgmPlays += 1;
      audio.play().catch(() => {
        if (audio === bgmAudio) {
          bgmPaused = true;
          updateAudioButton(true);
        }
      });
    }
    updateAudioButton(true);
  });
}

window.PREVIEW_AUDIO = {
  bgm() {
    return {
      key: bgmKey,
      path: bgmPath,
      hasAudio: !!bgmAudio,
      paused: bgmPaused,
      volume: bgmAudio ? bgmAudio.volume : null,
      ducked: bgmDuck,
      plays: bgmPlays,
      creates: bgmCreates,
    };
  },
  voice() {
    return { active: !!voiceAudio, token: voiceToken };
  },
  sfx() {
    return lastSfxInfo;
  },
};

function renderPreview(opts) {
  if (!previewEl) initPreview();
  const bulk = !opts || opts.bulk !== false;
  const token = ++previewRenderToken;
  const hit = currentBlock();
  if (!hit) {
    previewBlockId = null;
    previewStage.innerHTML = '';
    previewPending.innerHTML = '';
    previewEmpty.hidden = false;
    stopVoice();
    lastSfxBlock = '';
    setBgmDuck(false);
    updateAudioButton(!!bgmAudio);
    return;
  }
  previewBlockId = hit.block.id;
  if (lastSfxBlock !== hit.block.id) {
    lastSfxBlock = hit.block.id;
    playBlockAudio(hit.block);
  }
  previewEmpty.hidden = true;
  const st = stageState(hit.scene, hit.block, { bulk });
  previewPending.innerHTML = '';
  let card = null;
  let ready = Promise.resolve();
  const body = previewEl && previewEl.querySelector('.preview__body');
  const playable = window.STAGE_ANIMATOR && typeof window.STAGE_ANIMATOR.play === 'function';
  const prev = typeof previousBlock === 'function' ? previousBlock(hit.block.id) : null;
  const textEnter = hit.block.type === 'dia' && (!prev || prev.block.type !== 'dia');
  const animated = playable && prev && window.STAGE_ANIMATOR.durationOf(hit.block) > 0;
  if (animated) {
    // 1→3 的规则：先瞬间显示 2 的状态，再只播放 2→3。
    const startState = stageState(prev.scene, prev.block);
    const startModel = stageLayers(prev.scene, prev.block, startState);
    if (body) body.style.aspectRatio = startModel.width + ' / ' + startModel.height;
    card = window.STAGE_RENDERER.create(startModel);
    card.dataset.noTextAnim = '1';
    previewStage.replaceChildren(card);
    setBgmDuck(!!st.eyecatch);
    syncBgm(st.bgm);
    ready = window.STAGE_RENDERER.render(card, startModel)
      .then(() => {
        if (token !== previewRenderToken) return null;
        return window.STAGE_ANIMATOR.play(card, hit.scene, hit.block, {
          token: () => token === previewRenderToken,
        });
      });
  } else {
    const model = stageLayers(hit.scene, hit.block, st);
    if (body) body.style.aspectRatio = model.width + ' / ' + model.height;
    card = window.STAGE_RENDERER.create(model);
    card.dataset.noTextAnim = textEnter ? '0' : '1';
    previewPending.appendChild(card);
    ready = playable
      ? window.STAGE_ANIMATOR.play(card, hit.scene, hit.block, { token: () => token === previewRenderToken })
      : window.STAGE_RENDERER.render(card, model);
  }
  ready
    .then(() => {
      if (token !== previewRenderToken) return;
      const swap = () => {
        if (token !== previewRenderToken) return;
        const alreadyVisible = card.parentNode === previewStage;
        previewStage.replaceChildren(card);
        if (!alreadyVisible && window.STAGE_RENDERER && window.STAGE_RENDERER.replayText) {
          window.STAGE_RENDERER.replayText(card);
        }
        setBgmDuck(!!st.eyecatch);
        syncBgm(st.bgm);
      };
      const oldBox = previewStage.querySelector('.stage__box');
      const duration = textAnimationDuration();
      if (oldBox && textEnter && st.msg === 'middle' && duration > 0) {
        oldBox.classList.add('is-text-out');
        window.setTimeout(swap, Math.round(duration * 0.45));
      } else {
        swap();
      }
    })
    .catch(() => {});
}

initPreview();
if (window.RES && window.RES.on)
  window.RES.on(() => {
    if (typeof invalidateStageCache === 'function') invalidateStageCache();
    renderPreview();
  });
