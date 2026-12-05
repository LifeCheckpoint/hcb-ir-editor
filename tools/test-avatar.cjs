#!/usr/bin/env node
'use strict';

/*
 * 小头像验收：用真实游戏目录 + 映射表，检查
 * - 底图分辨率 = 小头像时，站位/位置/图层被禁用
 * - 映射到 020103W / 020103W_F
 * - 预览对话框左侧出现合成后的头像
 *
 * 需要：
 *   GAME_DIR=... MAP_FILE=... node tools/test-avatar.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const capture = path.join(ROOT, 'tools', 'capture.cjs');
const png = path.join(ROOT, 'shots', 'avatar.png');

const game = process.env.GAME_DIR || '';
const map = process.env.MAP_FILE || path.join(ROOT, 'mappings', 'zhongxiaye.toml');
if (!game) {
  console.error('缺少 GAME_DIR；请指向含 graph/020103W 的游戏目录');
  process.exit(2);
}

const env = Object.assign({}, process.env, { GAME_DIR: game, MAP_FILE: map, AVATAR_SELECT: 'dia' });
delete env.ELECTRON_RUN_AS_NODE;
delete env.AVATAR_SCRIPT;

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
  const output = execFileSync(electron, [capture, png, 'avatar'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120000,
  });
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('没有找到 capture JSON 输出');
  const info = JSON.parse(output.slice(start, end + 1));
  if (info.error) throw new Error(info.error);

  const first = info.first || {};
  check('small-avatar body is wired', first.pick && first.pick.body === '020103W', info);
  check('small-avatar face sheet is wired', first.pick && first.pick.sheet === '020103W_F', info);
  check('站位 is disabled', first.disabled && first.disabled.pos === true, info);
  check('位置 is disabled', first.disabled && first.disabled.x === true, info);
  check('图层 is disabled', first.disabled && first.disabled.lyr === true, info);
  check('立绘 picker stays enabled', first.disabled && first.disabled.sprite === false, info);

  check('state carries the avatar', info.avatarState && info.avatarState.cha === '2', info);
  check('stage model has the avatar', info.avatar && info.avatar.body === '020103W' && info.avatar.sheet === '020103W_F', info);
  check('dialogue text is present', !!info.state && !!info.state.text, info);
  check('message box shows the avatar', !!info.box && /\bhas-avatar\b/.test(info.box.className) && !!info.box.avatar, info);
  check('avatar image has a src', !!(info.box && info.box.avatar && info.box.avatar.src), info);
  check('avatar has a visible size', !!(info.box && info.box.avatar && info.box.avatar.width > 10 && info.box.avatar.height > 10), info);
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
console.log('all small-avatar checks passed');
