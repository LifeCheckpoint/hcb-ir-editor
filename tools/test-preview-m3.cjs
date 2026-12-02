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
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'm3-test.png'), 'm3'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  check('sprite tint', info.tint && info.tint.r === 255 && info.tint.g === 80, info);
  check('snow state', info.snow === '1', info);
  check('canvas present', info.canvas === true, info);
  console.log('all M3 preview checks passed');
} catch (err) {
  console.error('M3 preview check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
