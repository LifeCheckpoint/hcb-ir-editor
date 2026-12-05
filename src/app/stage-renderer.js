/* ==========================================================================
   静态舞台渲染器：StageModel 给的层模型 → 一块 Canvas + 顶层文字 DOM。
   不复制 RFVP 的 prim 树，只保留“插入顺序 + 相机投影 + 文字上层”三条语义。
   ========================================================================== */

(function (root) {
  'use strict';

  const imageCache = new Map();
  const compositeCache = new Map();
  const tintCache = new Map();
  const avatarCache = new Map();
  const stats = { renders: 0, canvasResizes: 0, overlayRebuilds: 0 };

  function el(tag, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function cacheSet(map, key, value, limit) {
    map.set(key, value);
    while (map.size > limit) map.delete(map.keys().next().value);
  }

  function loadImage(url) {
    if (!url) return Promise.reject(new Error('no image'));
    if (imageCache.has(url)) return imageCache.get(url);
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
    cacheSet(imageCache, url, p, 16);
    p.catch(() => {
      if (imageCache.get(url) === p) imageCache.delete(url);
    });
    return p;
  }

  function entryImage(entry, width) {
    if (!entry || !root.RES || !root.RES.thumb) return Promise.resolve(null);
    const key = (entry.path || '') + ':' + entry.offset + ':' + (entry.size || '') + ':' + width;
    if (imageCache.has(key)) return imageCache.get(key);
    const p = root.RES.thumb(entry, width)
      .then((url) => (url ? loadImage(url) : null))
      .catch(() => null);
    cacheSet(imageCache, key, p, 16);
    return p;
  }

  function spriteComposite(sprite, body, sheet) {
    if (!body) return null;
    const key = [
      sprite.entry && sprite.entry.path, sprite.entry && sprite.entry.offset,
      sprite.sheet && sprite.sheet.entry && sprite.sheet.entry.path,
      sprite.sheet && sprite.sheet.entry && sprite.sheet.entry.offset,
      sprite.w, sprite.h, sprite.face,
    ].join('|');
    if (!sprite.sheet || !sheet) return body;
    if (compositeCache.has(key)) return compositeCache.get(key);
    const w = Math.max(1, Math.round(sprite.w || body.naturalWidth));
    const h = Math.max(1, Math.round(sprite.h || body.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(body, 0, 0, w, h);
    const cols = sprite.sheet.cols || 6;
    const cells = sprite.sheet.cells || 1;
    const idx = faceIndex(sprite.face, cells);
    const srcCellW = sprite.sheet.drawCellW || sprite.sheet.cellW;
    const srcCellH = sprite.sheet.drawCellH || sprite.sheet.cellH;
    const dstCellW = sprite.sheet.cellW || srcCellW;
    const dstCellH = sprite.sheet.cellH || srcCellH;
    // RFVP 的 PartsSelect 是矩形像素拷贝（连同透明像素一起覆盖），
    // 不是 Canvas 默认的 alpha 混合；先清掉目标矩形，避免身体底图的默认脸透出来。
    ctx.clearRect(sprite.sheet.faceX || 0, sprite.sheet.faceY || 0, dstCellW, dstCellH);
    ctx.drawImage(
      sheet,
      (idx % cols) * srcCellW,
      Math.floor(idx / cols) * srcCellH,
      srcCellW,
      srcCellH,
      sprite.sheet.faceX || 0,
      sprite.sheet.faceY || 0,
      dstCellW,
      dstCellH
    );
    cacheSet(compositeCache, key, canvas, 8);
    return canvas;
  }

  async function spriteImage(layer) {
    const body = await entryImage(layer.entry, layer.w || 900);
    if (!body) return null;
    let sheet = null;
    if (layer.sheet && layer.sheet.entry) {
      // 关键：按整张表情表的原生宽度解码，让每个 cell 都是整数像素。
      // 先解码成 700px 再放大回原生尺寸会引入 0.5px 级采样误差，
      // 表情边缘（头发/脸框）就会出现一条细线或漂移。
      const nativeW = (layer.sheet.cellW || 1) * (layer.sheet.cols || 6);
      const data = await root.RES.sheet(layer.sheet.entry, nativeW).catch(() => null);
      if (data && data.dataUrl) sheet = await loadImage(data.dataUrl).catch(() => null);
      if (sheet && data) {
        layer.sheet = Object.assign({}, layer.sheet, data, {
          drawCellW: data.cellW,
          drawCellH: data.cellH,
        });
      }
    }
    return spriteComposite(layer, body, sheet);
  }

  /* 小头像走 DOM 消息框，先在 canvas 里把身体 + 表情合成好，再转成 img。 */
  async function avatarDataUrl(avatar) {
    if (!avatar || !avatar.entry) return null;
    const key = [
      avatar.entry.path, avatar.entry.offset,
      avatar.sheet && avatar.sheet.entry && avatar.sheet.entry.path,
      avatar.sheet && avatar.sheet.entry && avatar.sheet.entry.offset,
      avatar.face, avatar.w, avatar.h,
    ].join('|');
    if (avatarCache.has(key)) return avatarCache.get(key);
    const image = await spriteImage(avatar);
    const url = image ? image.toDataURL('image/png') : null;
    if (url) cacheSet(avatarCache, key, url, 8);
    return url;
  }

  function placeholder(ctx, x, y, w, h, label) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, Math.max(2, w), Math.max(2, h));
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(x, y, Math.max(2, w), Math.max(2, h));
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(label || '资源缺失'), x + w / 2, y + h / 2);
    ctx.restore();
  }

  function drawBackgroundLayer(ctx, model, image, layer, alpha) {
    const w = model.width;
    const h = model.height;
    if (!layer || !image) return;
    // 背景图不一定等于舞台尺寸：这一作的背景是 1600×900，
    // 而游戏设计分辨率是 1280×720。按图的原生像素画，再让 V3D 缩放裁切，
    // 不能把背景强行拉伸到舞台大小。
    const iw = (layer.entry && layer.entry.w) || image.naturalWidth || image.width || w;
    const ih = (layer.entry && layer.entry.h) || image.naturalHeight || image.height || h;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = Math.max(0, Math.min(1, alpha / 255));
    ctx.translate(w / 2 + layer.tx, h / 2 + layer.ty);
    ctx.scale(layer.scale, layer.scale);
    ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }

  function drawBackground(ctx, model, image) {
    drawBackgroundLayer(ctx, model, image, model.layers.find((x) => x.kind === 'bg'), null);
  }

  function snapshotLayer(layer) {
    return {
      kind: layer.kind,
      key: layer.key,
      left: layer.left,
      top: layer.top,
      width: layer.width,
      height: layer.height,
      scale: layer.scale,
      tx: layer.tx,
      ty: layer.ty,
      x: layer.x,
      y: layer.y,
      zoom: layer.zoom,
      alpha: layer.alpha,
      entryPath: layer.entry && layer.entry.path,
      entryOffset: layer.entry && layer.entry.offset,
    };
  }

  function previousLayer(frame, layer) {
    if (!frame || !frame.layers) return null;
    if (layer.kind === 'sprite') return frame.layers.find((p) => p.kind === 'sprite' && p.key === layer.key);
    return frame.layers.find((p) => p.kind === layer.kind &&
      p.entryPath === (layer.entry && layer.entry.path) &&
      p.entryOffset === (layer.entry && layer.entry.offset));
  }

  /* Draw a short directional trail from the previous preview frame. This is
     enough to read fast sprite/V3D moves without running a full postprocess. */
  function motionGhosts(layer, prev, strength) {
    if (!prev || strength <= 0) return [];
    const count = Math.min(6, 2 + Math.round(strength / 16));
    const fields = layer.kind === 'sprite'
      ? ['left', 'top', 'width', 'height']
      : layer.kind === 'cg'
        ? ['x', 'y', 'zoom']
        : ['scale', 'tx', 'ty'];
    const eps = fields.includes('scale') || fields.includes('zoom') ? 0.002 : 0.4;
    const moved = fields.some((key) => Math.abs((Number(layer[key]) || 0) - (Number(prev[key]) || 0)) > eps);
    if (!moved) return [];
    const out = [];
    for (let i = count; i >= 1; i -= 1) {
      const p = i / (count + 1);
      const ghost = Object.assign({}, layer);
      fields.forEach((key) => {
        const a = Number(prev[key]) || 0;
        const b = Number(layer[key]) || 0;
        ghost[key] = a + (b - a) * p;
      });
      ghost.__weight = (0.06 + strength / 500) * (1 - p * 0.55);
      out.push(ghost);
    }
    return out;
  }

  function drawCg(ctx, layer, image, alpha) {
    if (!image) return;
    const w = modelWidth(ctx);
    const h = modelHeight(ctx);
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const fit = Math.min(w / iw, h / ih);
    const scale = fit * (layer.zoom || 1) * (layer.camDepth ? 2000 / layer.camDepth : 1);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(image, (w - dw) / 2 + (layer.x || 0), (h - dh) / 2 + (layer.y || 0), dw, dh);
    ctx.restore();
  }

  function drawEyecatchBg(ctx, image) {
    const w = modelWidth(ctx);
    const h = modelHeight(ctx);
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }

  function drawEyecatchTitle(ctx, image) {
    const w = modelWidth(ctx);
    const h = modelHeight(ctx);
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const tw = w * 0.32;
    const th = tw * (ih / iw);
    ctx.drawImage(image, w * 0.54, h * 0.52, tw, th);
  }

  function modelWidth(ctx) {
    return ctx.canvas.width;
  }

  function modelHeight(ctx) {
    return ctx.canvas.height;
  }

  function create(model) {
    const stage = el('div', 'stage stage--canvas' + (model.dark ? ' is-dark' : '') + (model.screen ? ' is-screen-' + model.screen : ''));
    stage.style.aspectRatio = model.width + ' / ' + model.height;
    const canvas = el('canvas', 'stage__canvas');
    canvas.width = model.width;
    canvas.height = model.height;
    stage.appendChild(canvas);
    const overlay = el('div', 'stage__overlay');
    stage.appendChild(overlay);
    return stage;
  }

  function messageHtml(message) {
    if (!message || !message.textVisible || (!message.text && !message.speaker)) return '';
    let text = stageTextHtml(message.text || '');
    if (message.speaker && message.text && !stageHasOuterQuotes(message.text)) text = '「' + text + '」';
    return (message.speaker ? '<span class="stage__speaker">' + esc(message.speaker) + '</span>' : '') +
      '<span class="stage__text">' + text + '</span>';
  }

  function textDuration() {
    const settings = root.PROJECT_SETTINGS && root.PROJECT_SETTINGS.get();
    const n = Number(settings && settings.preview && settings.preview.textDuration);
    return Number.isFinite(n) ? Math.max(0, Math.min(3000, n)) : 300;
  }

  function makeMessageBox(message, avatarSrc) {
    const box = el('div', 'stage__box' + (avatarSrc ? ' has-avatar' : ''));
    if (message.mode === 'middle') box.classList.add('is-middle');
    if (!message.boxVisible) box.classList.add('is-bare');
    if (avatarSrc) {
      const avatar = el('img', 'stage__avatar');
      avatar.src = avatarSrc;
      avatar.alt = '';
      box.appendChild(avatar);
    }
    const messageEl = el('div', 'stage__message');
    messageEl.innerHTML = messageHtml(message);
    box.appendChild(messageEl);
    return box;
  }

  function updateMessage(stage, model) {
    const overlay = stage.querySelector('.stage__overlay');
    if (!overlay) return;
    const message = model.message || {};
    const sig = JSON.stringify(message) + '|' + (model.avatar ? model.avatar.key : '') + '|' + (model.avatarSrc ? model.avatarSrc.length : 0);
    if (stage.__messageSig === sig) return;
    stage.__messageSig = sig;
    stats.overlayRebuilds += 1;

    const token = (stage.__textAnimToken || 0) + 1;
    stage.__textAnimToken = token;
    const noTextAnimation = stage.dataset && stage.dataset.noTextAnim === '1';
    const duration = noTextAnimation ? 0 : textDuration();
    stage.style.setProperty('--stage-text-duration', duration + 'ms');
    const oldBox = overlay.querySelector('.stage__box');

    if (!message.textVisible || (!message.text && !message.speaker && !model.avatarSrc)) {
      overlay.innerHTML = '';
      return;
    }

    const mount = (box, className) => {
      if (token !== stage.__textAnimToken) return;
      overlay.innerHTML = '';
      stage.__textEnterClass = className || '';
      if (className && duration > 0) box.classList.add(className);
      overlay.appendChild(box);
    };

    // 居中模式先让旧文字整体淡出，再让新文字整体淡入。
    if (message.mode === 'middle' && oldBox && duration > 0) {
      oldBox.classList.add('is-text-out');
      window.setTimeout(() => {
        if (token !== stage.__textAnimToken) return;
        mount(makeMessageBox(message, model.avatarSrc), 'is-text-fade-in');
      }, Math.round(duration * 0.45));
      return;
    }

    overlay.innerHTML = '';
    const box = makeMessageBox(message, model.avatarSrc);
    stage.__textEnterClass = duration > 0 ? (message.mode === 'middle' ? 'is-text-fade-in' : 'is-text-wipe') : '';
    if (stage.__textEnterClass) box.classList.add(stage.__textEnterClass);
    overlay.appendChild(box);
  }

  function replayText(stage) {
    const box = stage.querySelector('.stage__box');
    const enterClass = stage.__textEnterClass;
    if (!box || !enterClass) return;
    box.classList.remove('is-text-wipe', 'is-text-fade-in', 'is-text-out');
    // 重新触发同一个 CSS 动画，让隐藏预渲染后的文字从第一帧开始显示。
    const message = box.querySelector('.stage__message');
    if (message) {
      message.style.animation = 'none';
      void message.offsetWidth;
      message.style.animation = '';
    }
    box.classList.add(enterClass);
  }

  function tintedImage(image, tint) {
    if (!tint || (!tint.r && !tint.g && !tint.b)) return image;
    const key = 'tint:' + (tint.r || 0) + ':' + (tint.g || 0) + ':' + (tint.b || 0) + ':' + (image.src || '').slice(-40);
    if (tintCache.has(key)) return tintCache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = 'rgb(' + (tint.r || 0) + ',' + (tint.g || 0) + ',' + (tint.b || 0) + ')';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    cacheSet(tintCache, key, canvas, 8);
    return canvas;
  }

  function drawSnow(ctx, model) {
    if (!model.snow && !model.fog) return;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const count = model.snow ? 90 : 40;
    let seed = Number(model.snow) || 1;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.save();
    if (model.fog) {
      const grad = ctx.createLinearGradient(0, h * 0.35, 0, h);
      grad.addColorStop(0, 'rgba(235,242,245,0)');
      grad.addColorStop(1, 'rgba(235,242,245,.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = model.fog ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.8)';
    for (let i = 0; i < count; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 1 + rand() * 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  async function prepare(model) {
    for (const layer of model.layers) {
      if (layer.kind === 'bg' || layer.kind === 'bg-blur' || layer.kind === 'cg' ||
          layer.kind === 'eyecatch-bg' || layer.kind === 'eyecatch-title') await entryImage(layer.entry, model.width);
      else if (layer.kind === 'sprite') await spriteImage(layer);
    }
  }

  async function render(stage, model) {
    stats.renders += 1;
    const canvas = stage.querySelector('.stage__canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = model.width;
    const h = model.height;
    // 设置 canvas.width/height 会清空并重建 backing store；只在尺寸真正变化时做。
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      stats.canvasResizes += 1;
    }
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = model.fill || '#efede8';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const motion = model.motion || { x: 0, y: 0, z: 0 };
    const blurStrength = Math.max(0, Math.min(100, Number(model.motionBlur) || 0));
    const prevFrame = model.motionBlurFrom ? { layers: model.motionBlurFrom } : stage.__motionFrame;
    const ghostFilter = 'blur(' + (0.7 + blurStrength / 70).toFixed(1) + 'px)';
    ctx.save();
    ctx.translate(Number(motion.x) || 0, Number(motion.y) || 0);

    if (model.bgRequested) placeholder(ctx, 0, 0, w, h, '背景缺失');

    for (const layer of model.layers) {
      if (layer.kind === 'eyecatch-bg') {
        const image = await entryImage(layer.entry, w);
        if (image) drawEyecatchBg(ctx, image);
        else placeholder(ctx, 0, 0, w, h, '过场图缺失');
      } else if (layer.kind === 'eyecatch-title') {
        const image = await entryImage(layer.entry, w);
        if (image) drawEyecatchTitle(ctx, image);
      } else if (layer.kind === 'eyecatch-missing') {
        placeholder(ctx, 0, 0, w, h, '过场图缺失');
      } else if (layer.kind === 'bg') {
        const bg = await entryImage(layer.entry, w);
        if (bg) {
          const ghosts = motionGhosts(layer, previousLayer(prevFrame, layer), blurStrength);
          if (ghosts.length) {
            ctx.save();
            ctx.filter = ghostFilter;
            ghosts.forEach((ghost) => drawBackgroundLayer(ctx, model, bg, ghost, ghost.__weight * 255));
            ctx.restore();
          }
          drawBackgroundLayer(ctx, model, bg, layer, layer.alpha);
        } else placeholder(ctx, 0, 0, w, h, '背景缺失');
      } else if (layer.kind === 'bg-blur') {
        const blur = await entryImage(layer.entry, w);
        if (blur) {
          const ghosts = motionGhosts(layer, previousLayer(prevFrame, layer), blurStrength);
          if (ghosts.length) {
            ctx.save();
            ctx.filter = ghostFilter;
            ghosts.forEach((ghost) => drawBackgroundLayer(ctx, model, blur, ghost,
              (ghost.alpha == null ? 255 : ghost.alpha) * ghost.__weight));
            ctx.restore();
          }
          drawBackgroundLayer(ctx, model, blur, layer, layer.alpha);
        }
      } else if (layer.kind === 'sprite') {
        const image = await spriteImage(layer);
        if (image) {
          motionGhosts(layer, previousLayer(prevFrame, layer), blurStrength).forEach((ghost) => {
            ctx.save();
            ctx.filter = ghostFilter;
            ctx.globalAlpha = Math.max(0, Math.min(1,
              (ghost.alpha == null ? 255 : ghost.alpha) / 255 * ghost.__weight));
            ctx.drawImage(tintedImage(image, layer.tint), ghost.left, ghost.top, ghost.width, ghost.height);
            ctx.restore();
          });
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, (layer.alpha == null ? 255 : layer.alpha) / 255));
          ctx.drawImage(tintedImage(image, layer.tint), layer.left, layer.top, layer.width, layer.height);
          ctx.restore();
        } else {
          placeholder(ctx, layer.left, layer.top, layer.width || 100, layer.height || 100, '立绘缺失');
        }
      } else if (layer.kind === 'cg') {
        const cg = await entryImage(layer.entry, w);
        if (cg) {
          const ghosts = motionGhosts(layer, previousLayer(prevFrame, layer), blurStrength);
          if (ghosts.length) {
            ctx.save();
            ctx.filter = ghostFilter;
            ghosts.forEach((ghost) => drawCg(ctx, ghost, cg, ghost.__weight));
            ctx.restore();
          }
          drawCg(ctx, layer, cg);
        } else placeholder(ctx, 0, 0, w, h, 'CG 缺失');
      }
    }
    ctx.restore();
    stage.__motionFrame = { layers: model.layers.map(snapshotLayer) };
    if (model.cgRequested) placeholder(ctx, 0, 0, w, h, 'CG 缺失');
    drawSnow(ctx, model);

    model.avatarSrc = model.avatar ? await avatarDataUrl(model.avatar) : null;

    if (model.screen === 'white' || model.screen === 'black') {
      ctx.save();
      ctx.globalAlpha = model.screenAlpha == null ? 1 : model.screenAlpha;
      ctx.fillStyle = model.screen === 'white' ? '#ffffff' : '#000000';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (model.screen === 'eyecatch' || model.screen === 'movie') {
      ctx.fillStyle = 'rgba(247,246,243,.86)';
      ctx.fillRect(0, 0, w, h);
    }
    if (model.effectFlash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, model.effectFlash);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    updateMessage(stage, model);
  }

  function resetStats() {
    stats.renders = 0;
    stats.canvasResizes = 0;
    stats.overlayRebuilds = 0;
  }

  root.STAGE_RENDERER = { create, render, prepare, replayText, stats, resetStats };
})(window);
