/* ==========================================================================
   hcb-ir-editor · 关闭前确认
   ========================================================================== */

'use strict';

let closeConfirmModal = null;
let closeConfirmKey = null;
let closeConfirmSaving = false;

function closeConfirmRespond(action) {
  if (closeConfirmSaving && action !== 'close') return;
  if (window.shell && typeof window.shell.respondClose === 'function') window.shell.respondClose(action);
  closeCloseConfirm();
}

function closeCloseConfirm() {
  if (!closeConfirmModal) return;
  closeConfirmModal.remove();
  closeConfirmModal = null;
  closeConfirmSaving = false;
  if (closeConfirmKey) {
    document.removeEventListener('keydown', closeConfirmKey, true);
    closeConfirmKey = null;
  }
}

function openCloseConfirm() {
  if (closeConfirmModal) return;
  if (typeof closeSelect === 'function') closeSelect(true);
  if (typeof closeMenu === 'function') closeMenu();

  const name = window.PROJECT ? window.PROJECT.name() : '当前项目';
  const overlay = el('div', 'modal');
  const scrim = el('div', 'modal__scrim');
  const panel = el('div', 'modal__panel close-confirm');
  overlay.appendChild(scrim);
  overlay.appendChild(panel);

  panel.innerHTML =
    '<div class="close-confirm__head"><b>关闭 hcb-ir-editor</b>' +
    '<button class="btn-ghost btn-ghost--icon close-confirm__x" type="button" aria-label="关闭">' + icon('x', 'icon icon--14') + '</button></div>' +
    '<div class="close-confirm__body">' +
    '<div class="close-confirm__glyph">' + icon('alert-triangle', 'icon icon--20') + '</div>' +
    '<div class="close-confirm__text"><b>「' + esc(name) + '」还有未保存的修改</b>' +
    '<p>直接关闭会丢失这些修改。要保存后再退出吗？</p></div></div>' +
    '<div class="close-confirm__error" hidden></div>' +
    '<div class="close-confirm__foot">' +
    '<button class="btn-ghost close-confirm__cancel" type="button">取消</button>' +
    '<button class="btn-ghost close-confirm__discard" type="button">不保存</button>' +
    '<button class="btn-primary close-confirm__save" type="button">保存并退出</button>' +
    '</div>';

  const error = panel.querySelector('.close-confirm__error');
  const save = panel.querySelector('.close-confirm__save');
  const discard = panel.querySelector('.close-confirm__discard');
  const cancel = panel.querySelector('.close-confirm__cancel');

  const fail = (message) => {
    error.hidden = false;
    error.textContent = message;
    save.disabled = false;
    discard.disabled = false;
    cancel.disabled = false;
    save.textContent = '保存并退出';
    closeConfirmSaving = false;
  };

  const doSave = async () => {
    if (closeConfirmSaving) return;
    closeConfirmSaving = true;
    error.hidden = true;
    save.disabled = true;
    discard.disabled = true;
    cancel.disabled = true;
    save.textContent = '保存中…';
    let ok = false;
    try {
      ok = !!(window.PROJECT && (await window.PROJECT.save()));
    } catch (_) {
      ok = false;
    }
    if (ok) closeConfirmRespond('close');
    else fail('保存没有完成，项目仍未退出。');
  };

  panel.querySelector('.close-confirm__x').addEventListener('click', () => closeConfirmRespond('cancel'));
  scrim.addEventListener('click', () => closeConfirmRespond('cancel'));
  cancel.addEventListener('click', () => closeConfirmRespond('cancel'));
  discard.addEventListener('click', () => closeConfirmRespond('close'));
  save.addEventListener('click', doSave);

  closeConfirmKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeConfirmRespond('cancel');
    }
  };
  document.addEventListener('keydown', closeConfirmKey, true);

  document.body.appendChild(overlay);
  closeConfirmModal = overlay;
  save.focus();
}

function handleCloseRequest() {
  if (!window.PROJECT || typeof window.PROJECT.isDirty !== 'function' || !window.PROJECT.isDirty()) {
    closeConfirmRespond('close');
    return;
  }
  openCloseConfirm();
}

if (window.shell && typeof window.shell.onCloseRequest === 'function') {
  window.shell.onCloseRequest(handleCloseRequest);
}

window.CLOSE_CONFIRM = {
  request: handleCloseRequest,
  close: closeCloseConfirm,
};
