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
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'bgm-test.png'), 'bgmdebug'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  check('bgm key is logical', info.first && info.first.key === 'bgm:1', info);
  check('bgm starts once', info.first && info.first.plays === 1 && info.first.creates === 1, info);
  check('same block does not restart bgm', info.second && info.second.plays === 1 && info.second.creates === 1, info);
  check('bgm resolves bgm.bin', info.first && /[\\/]bgm[\\/]001$/.test(info.first.path || ''), info);
  check('se resolves se.bin', info.sfx && /[\\/]se[\\/]001$/.test(info.sfx.path || ''), info);
  console.log('all BGM preview checks passed');
} catch (err) {
  console.error('BGM preview check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
