#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const capture = path.join(ROOT, 'tools', 'capture.cjs');
const game = process.env.GAME_DIR || '';
if (!game) {
  console.error('缺少 GAME_DIR');
  process.exit(1);
}
const env = Object.assign({}, process.env, { GAME_DIR: game, MAP_FILE: path.join(ROOT, 'mappings', 'zhongxiaye.toml') });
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
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'textanim-test.png'), 'textanim'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  check('middle text fades in', info.middle && info.middle.animation === 'stage-text-fade-in', info);
  check('normal text wipes in', info.normal && info.normal.animation === 'stage-text-wipe', info);
  check('consecutive text block wipes again', info.normal2 && info.normal2.animation === 'stage-text-wipe', info);
  check('setting controls duration', info.middle && info.middle.duration === '0.3s', info);
  const out2 = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'textanim-600.png'), 'textanim'], {
    cwd: ROOT,
    env: Object.assign({}, env, { TEXT_DURATION: '600' }),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const info2 = JSON.parse(out2.slice(out2.indexOf('{'), out2.lastIndexOf('}') + 1));
  check('duration setting applies', info2.middle && info2.middle.duration === '0.6s', info2);
  console.log('all text animation checks passed');
} catch (err) {
  console.error('text animation check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
