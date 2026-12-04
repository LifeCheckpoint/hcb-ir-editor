#!/usr/bin/env node
'use strict';

/*
 * M1 静态预览验收：真实启动隐藏窗口，逐例切块并检查 Canvas / 文字层。
 * 需要游戏目录：
 *   GAME_DIR=... node tools/test-preview-m1.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const electron = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const capture = path.join(ROOT, 'tools', 'capture.cjs');
const map = path.join(ROOT, 'mappings', 'zhongxiaye.toml');
const game = process.env.GAME_DIR || '';
const shots = path.join(ROOT, 'shots');
const env = Object.assign({}, process.env, {
  GAME_DIR: game,
  MAP_FILE: map,
});
delete env.ELECTRON_RUN_AS_NODE;

function parseInfo(output) {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('没有找到 capture JSON 输出');
  return JSON.parse(output.slice(start, end + 1));
}

function runCase(name, script, checks) {
  if (!game) throw new Error('缺少 GAME_DIR');
  fs.mkdirSync(shots, { recursive: true });
  const png = path.join(shots, 'm1-test-' + name + '.png');
  const args = [capture, png, 'm1'];
  const childEnv = Object.assign({}, env, { M1_CASE: name });
  if (script) childEnv.M1_SCRIPT = script;
  const output = execFileSync(electron, args, {
    cwd: ROOT,
    env: childEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  const info = parseInfo(output);
  if (info.error) throw new Error(name + ': ' + info.error);
  checks(info);
  console.log('ok  ', name);
  return info;
}

function check(label, ok, info) {
  if (!ok) {
    console.error('FAIL', label, JSON.stringify(info));
    process.exitCode = 1;
  }
}

try {
  const near = (a, b, eps) => Math.abs(Number(a) - Number(b)) <= eps;

  const baseline = runCase('baseline', null, (info) => {
    check('baseline canvas', info.canvas && info.canvas.width === 1280 && info.canvas.height === 720, info);
    check('baseline text', info.text === '静态台词', info);
    // 舞台是 1280×720 设计分辨率；背景按 1600×900 原生像素、factor 2050 / z 2000 投影。
    const bg = (info.layers || []).find((x) => x.kind === 'bg');
    check('baseline bg scale', bg && near(bg.scale, 2050 / 2000, 0.0005), info);
    const sprite = ((info.layers || []).find((x) => x.kind === 'sprite') || {}).sprite;
    check(
      'baseline sprite geometry',
      !!sprite &&
        Math.abs(sprite.left - 555.625) <= 0.6 &&
        Math.abs(sprite.top - 141.875) <= 0.6 &&
        Math.abs(sprite.width - 706.875) <= 0.6 &&
        Math.abs(sprite.height - 1366.875) <= 0.6,
      info
    );
  });

  runCase('whitebox', '[white]\n[msg,boxout]\n[dia,白屏台词]', (info) => {
    check('white screen', /is-screen-white/.test(info.stageClass || ''), info);
    check('boxout hides box and text', !info.box && !info.text, info);
  });

  runCase('middle', '[msg,middle]\n[dia,中间台词]', (info) => {
    const b = info.boxRect || {};
    const s = info.stageRect || {};
    const center = (b.top + b.bottom) / 2;
    const stageCenter = (s.top + s.bottom) / 2;
    check('middle centered', Math.abs(center - stageCenter) < 3, info);
  });

  runCase('v3d', '[bg,500]\n[v3d,0,0,600]\n[bs,3,1,0,12,1,m,1600,0,0,1]\n[dia,v3d 台词]', (info) => {
    check('v3d text', info.text === 'v3d 台词', info);
    check('v3d canvas', info.canvas && info.canvas.width === 1280, info);
    const bg = (info.layers || []).find((x) => x.kind === 'bg');
    check('v3d bg scale', bg && near(bg.scale, 2050 / 1400, 0.0005), info);
    const blur = (info.layers || []).find((x) => x.kind === 'bg-blur');
    check('v3d bg blur from mapping', blur && blur.entryName === 'BG500b', info);
    const sprite = ((info.layers || []).find((x) => x.kind === 'sprite') || {}).sprite;
    check('v3d sprite scale', !!sprite && Math.abs(sprite.width - 1131) <= 0.6, info);
  });

  runCase('slots', '[bg,500]\n[bs,14,1,0,12,1,l,1600,-400,-400,1]\n[bs,3,1,0,18,1,r,1800,-350,-50,2]\n[dia,左右站位]', (info) => {
    const sprites = (info.layers || []).filter((x) => x.kind === 'sprite').map((x) => x.sprite);
    const left = sprites.find((x) => x.cha === '14');
    const right = sprites.find((x) => x.cha === '3');
    check('left slot anchor', left && Math.abs(left.left - 225.625) <= 0.6, info);
    check('right slot anchor', right && Math.abs(right.left - 556.667) <= 1.0, info);
  });

  runCase('posechange', '[bg,500]\n[bs,3,3,0,6,1,m,1600,0,0,1]\n[bs,3,1,0,18]\n[dia,四参换姿势]', (info) => {
    const sprite = ((info.layers || []).find((x) => x.kind === 'sprite') || {}).sprite;
    // 4 参 bs 的 pose 参数生效：pose3 悲 宽 967，pose1 基 宽 1131。
    check('4-param bs changes pose', sprite && Number(sprite.w) === 1131, info);
  });

  runCase('cg', '[cg,CG01_1]\n[dia,CG 台词]', (info) => {
    check('cg text', info.text === 'CG 台词', info);
    check('cg canvas', info.canvas && info.canvas.width === 1280, info);
  });

  runCase('missing', '[bg,999]\n[dia,缺失背景]', (info) => {
    check('missing bg keeps text', info.text === '缺失背景', info);
    check('missing bg canvas', info.canvas && info.canvas.width === 1280, info);
  });

  runCase('black', '[black]\n[dia,黑屏台词]', (info) => {
    check('black screen', /is-screen-black/.test(info.stageClass || ''), info);
    check('black text', info.text === '黑屏台词', info);
  });

  runCase('order', '[bs,3,1,0,12,1,m,1600,0,0,1]\n[cg,CG01_1]\n[dia,层序]', (info) => {
    const kinds = (info.layers || []).map((x) => x.kind);
    check('sprite then cg order', kinds.join(',') === 'sprite,cg', info);
  });

  runCase('spriteface', '[bg,500]\n[bs,14,1,0,29,1,m,1600,-400,-400,1]\n[dia,表情]', (info) => {
    check('sprite face canvas', info.canvas && info.canvas.width === 1280, info);
    check('sprite face text', info.text === '表情', info);
  });

  runCase('particlewhite', '[snow,1]\n[fog]\n[white]\n[dia,白屏]', (info) => {
    check('white screen', /is-screen-white/.test(info.stageClass || ''), info);
    check('white clears snow/fog', info.snow == null && info.fog === false, info);
  });

  runCase('particleblack', '[snow,1]\n[fog]\n[black]\n[dia,黑屏]', (info) => {
    check('black screen', /is-screen-black/.test(info.stageClass || ''), info);
    check('black clears snow/fog', info.snow == null && info.fog === false, info);
  });

  runCase('ruby', '[bg,500]\n[dia,……[???|能稍微听我说几句话吗。]]', (info) => {
    check('ruby rendered', !!info.ruby, info);
    check('ruby has stroke', info.ruby && parseFloat(info.ruby.stroke) > 0, info);
  });

  runCase('eyecatch', '[bgm,1]\n[bg,500]\n[bs,3,1,0,12,1,m,1600,0,0,1]\n[snow,1]\n[fog]\n[eyecatch,1]', (info) => {
    const kinds = (info.layers || []).map((x) => x.kind);
    check('eyecatch bg layer', kinds.includes('eyecatch-bg'), info);
    check('eyecatch title layer', kinds.includes('eyecatch-title'), info);
    check('eyecatch hides dialog', !info.box && !info.text, info);
    check('eyecatch clears other graphics', info.state && info.state.bg == null && info.state.sprites === 0 && info.state.snow == null && info.state.fog === false, info);
    check('eyecatch ducks bgm', info.bgm && info.bgm.ducked === true, info);
  });

  runCase('aftereyecatch', '[bgm,1]\n[eyecatch,1]\n[bg,500]', (info) => {
    check('bgm restores after eyecatch', info.bgm && info.bgm.ducked === false, info);
  });

  console.log('all M1 preview checks passed');
} catch (err) {
  console.error('M1 preview check failed:', String(err && err.message || err));
  process.exitCode = 1;
}
