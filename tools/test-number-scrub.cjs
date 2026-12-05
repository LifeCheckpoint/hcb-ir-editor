#!/usr/bin/env node
'use strict';

/*
 * 数值框拖动验收：真实隐藏窗口里用指针事件拖 vector 输入框。
 * 检查默认 10/px（取整十）、Ctrl 1/px、点击进入编辑、编辑时拖动不改值、写回块数据。
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const capture = path.join(ROOT, 'tools', 'capture.cjs');
const png = path.join(ROOT, 'shots', 'scrub.png');
const env = Object.assign({}, process.env, {
  MAP_FILE: path.join(ROOT, 'mappings', 'zhongxiaye.toml'),
});
delete env.ELECTRON_RUN_AS_NODE;

let failed = 0;
const check = (label, ok, info) => {
  if (ok) {
    console.log('ok  ', label);
    return;
  }
  failed += 1;
  console.error('FAIL', label, JSON.stringify(info));
};

try {
  fs.mkdirSync(path.join(ROOT, 'shots'), { recursive: true });
  const output = execFileSync(electron, [capture, png, 'scrub'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('没有找到 capture JSON 输出');
  const info = JSON.parse(output.slice(start, end + 1));
  if (info.error) throw new Error(info.error);

  const initial = Array.isArray(info.initial) ? info.initial.map(Number) : [];
  check('vector has 3 fields', initial.length === 3, info);
  check('initial values from project', initial[0] === -400 && initial[1] === -400 && initial[2] === 1600, info);
  check('cursor hints horizontal drag', info.cursor === 'ew-resize', info);
  check('voice id stays a plain input', !String(info.voiceClass || '').includes('control--scrub'), info);
  check('voice id keeps the text cursor', info.voiceCursor !== 'ew-resize', info);
  check('layer index stays a plain input', !String(info.lyrClass || '').includes('control--scrub'), info);
  check('layer index keeps the text cursor', info.lyrCursor !== 'ew-resize', info);
  check('pointerdown does not focus field', info.focusedOnDown === false, info);
  check('mouse-up click enters edit', info.focusedAfterClick === true, info);
  check('editing drag keeps the value', info.editDragValue === String(initial[0]), info);
  check('editing drag stays focused', info.editDragFocused === true, info);
  check('blur leaves edit state', info.blurred === true, info);

  check('drag 47px moves 470', Number(info.afterDrag) === initial[0] + 470, info);
  check('drag snaps to a multiple of 10', Number(info.afterDrag) % 10 === 0, info);
  check('block data follows drag', Number(info.dataAfterDrag) === Number(info.afterDrag), info);
  check('drag ends out of edit state', info.focusedAfterDrag === false, info);
  check('ctrl-drag 47px moves 47', Number(info.afterCtrlDrag) === Number(info.afterDrag) + 47, info);
  check('block data follows ctrl-drag', Number(info.dataAfterCtrl) === Number(info.afterCtrlDrag), info);
  check(
    'drag back snaps to a multiple of 10',
    Number(info.afterDragBack) === Math.round((Number(info.afterCtrlDrag) - 1000) / 10) * 10 && Number(info.afterDragBack) % 10 === 0,
    info
  );
  check('block data follows drag back', Number(info.dataAfterDragBack) === Number(info.afterDragBack), info);

  check('click keeps focus for typing', info.focused === true, info);
  check('typing replaces selected value', info.afterType === '5', info);
  check('typed value writes to block', Number(info.dataAfterType) === 5, info);
  check('field has scrub class', String(info.scrubClass || '').includes('control--scrub'), info);
  check('drag state cleaned up', info.bodyScrubbing === false, info);
  check('multi-select has two blocks', info.multiCount === 2, info);
  check(
    'multi drag writes both blocks',
    Array.isArray(info.multiValues) && info.multiValues.length === 2 && info.multiValues.every((v) => Number(v) === 100),
    info
  );
  check('multi inspector re-renders with new value', info.multiInputValue === '100', info);
  check('no console errors', output.includes('console errors: none'), output.slice(-800));
  check('screenshot written', fs.existsSync(png) && fs.statSync(png).size > 0, png);
} catch (err) {
  failed += 1;
  console.error('FAIL', err && err.stack ? err.stack : err);
}

if (failed) {
  console.error(failed + ' check(s) failed');
  process.exit(1);
}
console.log('all number scrub checks passed');
