/* ==========================================================================
   hcb-ir-editor · 数值输入
   数值框两种状态：
   - 浏览：左右拖动改值（默认 10/px，按住 Ctrl 为 1/px），不进入输入
   - 编辑：鼠标不动点一下才进入；编辑中的拖动保留原生选字
   ========================================================================== */

'use strict';

(function () {
  const DRAG_THRESHOLD = 3;
  const COARSE_STEP = 10;
  const FINE_STEP = 1;
  let activeFinish = null;

  /* 指针在窗口外松开时可能收不到 pointerup；下一次按下先收尾上一次拖动 */
  document.addEventListener(
    'pointerdown',
    () => {
      if (activeFinish) activeFinish(null, false);
    },
    true
  );

  const decimalsOf = (n) => {
    const text = String(n);
    const dot = text.indexOf('.');
    return dot < 0 ? 0 : Math.min(6, text.length - dot - 1);
  };

  const numberValue = (input) => {
    const n = Number(String(input.value).trim());
    return Number.isFinite(n) ? n : 0;
  };

  /**
   * 给一个 input[type=number] 装上“点击输入 / 拖动改值”。
   * @param {HTMLInputElement} input
   * @param {{min?: number, max?: number, step?: number, fineStep?: number}} [opts]
   */
  function bindNumberScrub(input, opts) {
    if (!input || input.dataset.numberScrub === '1') return input;
    input.dataset.numberScrub = '1';
    input.classList.add('control--scrub');

    const opt = opts || {};
    const attrNumber = (name) => {
      const raw = input.getAttribute(name);
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    };
    const min = opt.min != null ? Number(opt.min) : attrNumber('min');
    const max = opt.max != null ? Number(opt.max) : attrNumber('max');
    const coarse = opt.step != null ? Number(opt.step) : COARSE_STEP;
    const fine = opt.fineStep != null ? Number(opt.fineStep) : FINE_STEP;

    let drag = null;
    let frame = 0;
    let pending = null;

    const clamp = (n) => {
      if (min != null && Number.isFinite(min)) n = Math.max(min, n);
      if (max != null && Number.isFinite(max)) n = Math.min(max, n);
      return n;
    };

    const valueFor = (start, dx, precise) => {
      if (precise) {
        // Ctrl：保留原值的小数位，步长 1
        const precision = decimalsOf(start);
        const factor = Math.pow(10, precision);
        return clamp(Math.round((start + dx * fine) * factor) / factor);
      }
      // 普通拖动：对齐到 10 的整数倍，避免 Ctrl 拖过之后留下零头
      const raw = start + dx * coarse;
      return clamp(Math.round(raw / coarse) * coarse);
    };

    const apply = (n) => {
      pending = null;
      if (String(n) === String(input.value)) return;
      input.value = String(n);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const flush = () => {
      frame = 0;
      if (pending != null) apply(pending);
    };

    const queue = (n) => {
      pending = n;
      if (!frame) frame = requestAnimationFrame(flush);
    };

    const stopListening = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('blur', onBlur);
    };

    const enterEdit = () => {
      input.focus();
      try {
        input.select();
      } catch (_) {
        /* number 型在某些环境下没有 selection API，能聚焦就够了 */
      }
    };

    const finish = (e, allowEdit) => {
      if (!drag || (e && e.pointerId !== drag.pointerId)) return;
      const { moved, startValue, last } = drag;
      drag = null;
      stopListening();
      if (activeFinish === finish) activeFinish = null;
      input.classList.remove('is-scrubbing');
      document.body.classList.remove('is-scrubbing');
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (pending != null) apply(pending);
      if (moved && last !== startValue) input.dispatchEvent(new Event('change', { bubbles: true }));
      // 只有“按下去没动就松开”才进入输入状态
      if (allowEdit && !moved) enterEdit();
    };

    const onUp = (e) => finish(e, true);
    const onCancel = (e) => finish(e, false);
    const onBlur = () => finish(null, false);

    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!input.isConnected) {
        finish(e, false);
        return;
      }
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        finish(e, false);
        return;
      }
      const dx = e.clientX - drag.startX;
      if (!drag.moved) {
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        drag.moved = true;
        input.classList.add('is-scrubbing');
        document.body.classList.add('is-scrubbing');
      }
      const precise = e.ctrlKey || e.metaKey;
      const next = valueFor(drag.startValue, dx, precise);
      if (next === drag.last) return;
      drag.last = next;
      queue(next);
      e.preventDefault();
    };

    input.addEventListener('pointerdown', (e) => {
      if (!input.isConnected || e.button !== 0 || input.disabled || input.readOnly) return;
      // 编辑中：交给浏览器做文本选择，不接管拖动
      if (document.activeElement === input) return;
      if (drag) finish(null, false);
      e.preventDefault();
      drag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startValue: numberValue(input),
        last: numberValue(input),
        moved: false,
      };
      activeFinish = finish;
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('blur', onBlur);
    });

    return input;
  }

  window.bindNumberScrub = bindNumberScrub;
})();
