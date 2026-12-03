/* ==========================================================================
   M2 时间预览：只做“前一块状态 → 当前块状态”的一段插值。
   选中 3 号块时不会从当前停留的 1 号块补 1→2，
   而是直接取 2 号块的状态作为起点，再播放 2→3。
   ========================================================================== */

(function (root) {
  'use strict';

  const lerp = (a, b, t) => a + (b - a) * t;
  const num = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  function ease(name, t) {
    const x = Math.max(0, Math.min(1, t));
    if (name === 'ease-in') return x * x;
    if (name === 'ease-out') return 1 - (1 - x) * (1 - x);
    if (name === 'ease-in-out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    if (name === 'back-out') {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    if (name === 'bounce') {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    return x;
  }

  function currentEasing() {
    const settings = root.PROJECT_SETTINGS && root.PROJECT_SETTINGS.get();
    return (settings && settings.preview && settings.preview.easing) || 'linear';
  }

  function currentMotionBlur() {
    const settings = root.PROJECT_SETTINGS && root.PROJECT_SETTINGS.get();
    const n = Number(settings && settings.preview && settings.preview.motionBlur);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  }

  function durationOf(block) {
    if (!block) return 0;
    const d = block.data || {};
    if (block.type === 'bs_move' || block.type === 'v3d' || block.type === 'motion' || block.type === 'effect') {
      return Math.max(0, num(d.time, 0));
    }
    /* A bs block can introduce a sprite; give it a short appear window so the
       alpha ramp is visible instead of popping in at full opacity. */
    if (block.type === 'bs') return 300;
    if (block.type === 'bg') return 400;
    if (block.type === 'bs_fade' || block.type === 'bsfade') return 300;
    if (block.type === 'white' || block.type === 'black') return 400;
    if (block.type === 'shake') return 300;
    return 0;
  }

  function cloneState(state) {
    const sprites = {};
    Object.keys(state.sprites || {}).forEach((key) => {
      sprites[key] = Object.assign({}, state.sprites[key]);
    });
    return Object.assign({}, state, {
      sprites,
      spriteOrder: (state.spriteOrder || []).slice(),
      layerOrder: (state.layerOrder || []).slice(),
      camera: Object.assign({}, state.camera),
      motion: Object.assign({}, state.motion),
      shake: state.shake ? Object.assign({}, state.shake) : null,
    });
  }

  function spriteVisualKey(s) {
    const entry = s.entry || {};
    const sheet = s.sheet || {};
    const sheetEntry = sheet.entry || {};
    return [entry.path, entry.offset, sheetEntry.path, sheetEntry.offset, s.face, s.w, s.h].join('|');
  }

  function interpolateState(start, end, block, t) {
    const fade = block && (block.type === 'bs_fade' || block.type === 'bsfade');
    const screenFade = block && (block.type === 'white' || block.type === 'black');
    if (screenFade) {
      const state = cloneState(start);
      state.screen = end.screen;
      state.screenAlpha = t;
      return state;
    }
    const state = cloneState(end);
    if (block && block.type === 'bg' && start.bg != null && String(start.bg) !== String(end.bg)) {
      state.bgFrom = start.bg;
      state.bgFromDiff = start.bgDiff;
      state.bgFade = t;
    }
    state.camera.x = lerp(num(start.camera.x, 0), num(end.camera.x, 0), t);
    state.camera.y = lerp(num(start.camera.y, 0), num(end.camera.y, 0), t);
    state.camera.z = lerp(num(start.camera.z, 0), num(end.camera.z, 0), t);
    state.motion.x = lerp(num(start.motion.x, 0), num(end.motion.x, 0), t);
    state.motion.y = lerp(num(start.motion.y, 0), num(end.motion.y, 0), t);
    state.motion.z = lerp(num(start.motion.z, 0), num(end.motion.z, 0), t);

    const keys = new Set([...Object.keys(start.sprites || {}), ...Object.keys(end.sprites || {})]);
    const sprites = {};
    const crossfadeOld = new Map();
    keys.forEach((key) => {
      const a = start.sprites[key];
      const b = end.sprites[key];
      if (a && b) {
        const s = Object.assign({}, b);
        s.x = lerp(num(a.x, 0), num(b.x, 0), t);
        s.y = lerp(num(a.y, 0), num(b.y, 0), t);
        s.z = lerp(num(a.z, 1000), num(b.z, 1000), t);
        s.tint = b.tint || a.tint || null;
        if (spriteVisualKey(a) !== spriteVisualKey(b)) {
          /* Pose/cloth/expression changed: keep the old body underneath and
             dissolve the new body over it. */
          const oldKey = '__crossfade_old__' + key;
          const old = Object.assign({}, s, {
            entry: a.entry,
            sheet: a.sheet,
            face: a.face,
            w: a.w,
            h: a.h,
            alpha: (a.alpha == null ? 255 : a.alpha) * (1 - t),
          });
          sprites[oldKey] = old;
          crossfadeOld.set(key, oldKey);
          s.alpha = (b.alpha == null ? 255 : b.alpha) * t;
        } else {
          s.alpha = lerp(a.alpha == null ? 255 : a.alpha, b.alpha == null ? 255 : b.alpha, t);
        }
        sprites[key] = s;
      } else if (b) {
        /* New sprite: fade it in at its final layout instead of showing it
           fully opaque on the first frame. */
        const s = Object.assign({}, b);
        s.alpha = lerp(0, b.alpha == null ? 255 : b.alpha, t);
        sprites[key] = s;
      } else if (a && fade) {
        const s = Object.assign({}, a);
        s.alpha = lerp(a.alpha == null ? 255 : a.alpha, 0, t);
        sprites[key] = s;
      }
    });
    state.sprites = sprites;
    const order = (fade ? (start.spriteOrder || []) : (end.spriteOrder || [])).slice();
    const oldKeys = new Set(crossfadeOld.values());
    Object.keys(sprites).forEach((key) => {
      if (!oldKeys.has(key) && !order.includes(key)) order.push(key);
    });
    crossfadeOld.forEach((oldKey, key) => {
      const at = order.indexOf(key);
      if (at >= 0) order.splice(at, 0, oldKey);
      else order.push(oldKey);
    });
    state.spriteOrder = order;
    state.layerOrder = fade ? (start.layerOrder || []).slice() : (end.layerOrder || []).slice();
    if (block && block.type === 'shake') {
      const width = num(block.data.width, 0) || 12;
      state.motion.x += Math.sin(t * Math.PI * 8) * width * (1 - t);
    }
    if (block && block.type === 'effect') {
      state.effectFlash = Math.sin(Math.PI * t);
    }
    return state;
  }

  function play(stage, scene, block, opts) {
    const token = opts && opts.token;
    const isCurrent = () => !token || token() !== false;
    const prev = typeof previousBlock === 'function' ? previousBlock(block.id) : null;
    if (!prev) {
      const end = stageState(scene, block);
      return root.STAGE_RENDERER.render(stage, stageLayers(scene, block, end));
    }
    const start = stageState(prev.scene, prev.block);
    const end = stageState(scene, block);
    const duration = durationOf(block);
    if (!duration) {
      return root.STAGE_RENDERER.render(stage, stageLayers(scene, block, end));
    }
    const startModel = stageLayers(prev.scene, prev.block, start);
    const endModel = stageLayers(scene, block, end);
    const preload = Promise.all([
      root.STAGE_RENDERER.prepare(startModel),
      root.STAGE_RENDERER.prepare(endModel),
    ]);
    return preload.then(() => new Promise((resolve) => {
      const begun = performance.now();
      const easing = currentEasing();
      const frame = async (now) => {
        if (!isCurrent()) return resolve();
        const raw = Math.max(0, Math.min(1, (now - begun) / duration));
        const t = ease(easing, raw);
        const state = interpolateState(start, end, block, t);
        root.STAGE_ANIMATOR.current = { t: raw, blockId: block.id, state };
        const model = stageLayers(scene, block, state);
        /* Do not bake trailing copies into the final resting frame. */
        const blur = raw >= 1 ? 0 : currentMotionBlur();
        model.motionBlur = blur;
        if (blur > 0) {
          /* Use a fixed shutter window rather than one frame, so the trail is
             visible even for slow camera moves. */
          const shutter = Math.max(0, raw - (0.06 + (blur / 100) * 0.18));
          const shutterState = interpolateState(start, end, block, ease(easing, shutter));
          model.motionBlurFrom = stageLayers(scene, block, shutterState).layers;
        }
        await root.STAGE_RENDERER.render(stage, model);
        if (raw >= 1 || !isCurrent()) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }));
  }

  root.STAGE_ANIMATOR = { play, durationOf, interpolateState, ease, currentEasing, currentMotionBlur };
})(window);
