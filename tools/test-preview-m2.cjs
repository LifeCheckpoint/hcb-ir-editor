#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const capture = path.join(ROOT, 'tools', 'capture.cjs');
const game = process.env.GAME_DIR || '';
const map = path.join(ROOT, 'mappings', 'zhongxiaye.toml');

if (!game) {
  console.error('缺少 GAME_DIR');
  process.exit(1);
}

const env = Object.assign({}, process.env, { GAME_DIR: game, MAP_FILE: map });
delete env.ELECTRON_RUN_AS_NODE;

function check(label, ok, info) {
  if (!ok) {
    console.error('FAIL', label, JSON.stringify(info));
    process.exitCode = 1;
  } else {
    console.log('ok  ', label);
  }
}

try {
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'm2-test.png'), 'm2'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  check('prev is bs', info.prev && info.prev.type === 'bs', info);
  check('linear easing', info.easings && Math.abs(info.easings.linear - 0.5) < 1e-6, info);
  check('ease-in is quadratic', info.easings && Math.abs(info.easings.easeIn - 0.25) < 1e-6, info);
  check('ease-out is complement', info.easings && Math.abs(info.easings.easeOut - 0.75) < 1e-6, info);
  check('back-out overshoots', info.easings && info.easings.backOut > 1, info);
  check('bs_move interpolates', info.end && info.end.t > 0 && Number(info.end.x) > 0 && Number(info.end.x) < 120, info);
  check('v3d interpolates camera', info.v3d && info.v3d.t > 0 && info.v3d.camera.z > 0 && info.v3d.camera.z < 600, info);
  check('canvas resized once per stage', info.stats && info.stats.canvasResizes <= 2, info);
  check('message DOM not rebuilt every frame', info.stats && info.stats.overlayRebuilds < info.stats.renders, info);
  console.log('all M2 preview checks passed');
} catch (err) {
  console.error('M2 preview check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
