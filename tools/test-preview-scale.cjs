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
  const out = execFileSync(electron, [capture, path.join(ROOT, 'shots', 'previewscale-test.png'), 'previewscale'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const start = out.indexOf('{');
  const end = out.lastIndexOf('}');
  const info = JSON.parse(out.slice(start, end + 1));
  const small = info.small;
  const medium = info.medium;
  const large = info.large;
  check('small preview clamps text', small && small.text === '8px', info);
  check('medium preview matches base size', medium && Math.abs(parseFloat(medium.text) - 10) < 0.2, info);
  check('large preview scales text', large && parseFloat(large.text) > parseFloat(medium.text) * 1.5, info);
  check('box padding scales with text', large && parseFloat(large.padding) > parseFloat(medium.padding), info);
  console.log('all preview scale checks passed');
} catch (err) {
  console.error('preview scale check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
