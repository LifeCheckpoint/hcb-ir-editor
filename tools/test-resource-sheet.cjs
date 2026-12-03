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
const env = Object.assign({}, process.env, { GAME_DIR: game });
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
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'resource-sheet-test.png'), 'ressheet'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  check('sheet has 36 cells', info.cells === 36, info);
  check('sheet count label', /36 格/.test(info.count || ''), info);
  check('resolution variants labelled', info.layers && info.layers.includes('L 分辨率变体') && info.layers.includes('U 分辨率变体'), info);
  console.log('all resource sheet checks passed');
} catch (err) {
  console.error('resource sheet check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
