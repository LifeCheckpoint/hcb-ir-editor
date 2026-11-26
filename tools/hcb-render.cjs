'use strict';

/*
 * 隐藏 Electron 渲染器：给 bin/hcb.cjs render 用。
 * 不启动用户可见窗口，不依赖主窗口状态；只加载编辑器本身，注入项目，
 * 把指定块按 1600x900 舞台渲染成 PNG。
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { scanDirectory, decodeThumb, decodeSheet } = require(path.join(__dirname, '..', 'electron', 'scan'));

const ROOT = path.join(__dirname, '..');

function arg(name, fallback) {
  const at = process.argv.indexOf('--' + name);
  return at >= 0 && at + 1 < process.argv.length ? process.argv[at + 1] : fallback;
}

const projectFile = process.argv[2];
const resultFile = arg('result');
const outFile = arg('out');
const width = Math.max(320, Math.min(1920, Number(arg('width', 1280)) || 1280));
const height = Math.round((width * 9) / 16);
const blockId = arg('block');
const sceneId = arg('scene');
const assetSpec = arg('asset');

function writeResult(value) {
  if (resultFile) fs.writeFileSync(resultFile, JSON.stringify(value, null, 2), 'utf8');
}

function fail(message, extra) {
  const payload = Object.assign({ ok: false, message }, extra || {});
  writeResult(payload);
  console.error(JSON.stringify(payload));
  app.quit();
  process.exitCode = 1;
}

// 主窗口启动时可能尝试恢复上次项目；这里统一让它失败，随后注入命令行项目。
ipcMain.handle('project:read', () => ({ error: 'ignored by hcb render' }));
ipcMain.handle('project:write', () => ({ error: 'read-only renderer' }));
ipcMain.handle('project:pickOpen', () => null);
ipcMain.handle('project:pickSave', () => null);
ipcMain.handle('mapping:read', () => ({ error: 'no mapping' }));
ipcMain.handle('mapping:pick', () => null);
ipcMain.handle('dsl:pick', () => null);
ipcMain.handle('dsl:pickSave', () => null);
ipcMain.handle('dsl:read', () => ({ error: 'no dsl' }));
ipcMain.handle('dsl:write', () => ({ error: 'read-only renderer' }));
ipcMain.handle('res:scan', (_e, dir) => scanDirectory(dir));
ipcMain.handle('res:pick', () => null);
ipcMain.handle('res:thumb', (_e, req) => decodeThumb(req.file, req.off, req.size, req.w));
ipcMain.handle('res:sheet', (_e, req) => decodeSheet(req.file, req.off, req.size, req.w));
ipcMain.handle('res:audio', (_e, req) => {
  const fd = fs.openSync(req.file, 'r');
  const buf = Buffer.alloc(req.size);
  try {
    fs.readSync(fd, buf, 0, req.size, req.off);
  } finally {
    fs.closeSync(fd);
  }
  return { bytes: buf, magic: buf.subarray(0, 4).toString('latin1') };
});

app.whenReady().then(async () => {
  try {
    const text = fs.readFileSync(projectFile, 'utf8');
    const project = JSON.parse(text);
    const rev = 'sha256:' + crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
    const win = new BrowserWindow({
      show: false,
      width,
      height,
      useContentSize: true,
      frame: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: path.join(ROOT, 'electron', 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    await win.loadFile(path.join(ROOT, 'src', 'index.html'));
    await new Promise((r) => setTimeout(r, 500));

    const target = blockId || sceneId;
    const info = await win.webContents.executeJavaScript(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      window.PROJECT.apply(${JSON.stringify(project)});
      if (${JSON.stringify(project.game && project.game.root || '')} && window.shell && window.shell.scanResources) {
        const scan = await window.shell.scanResources(${JSON.stringify(project.game && project.game.root || '')});
        if (scan && !scan.error) {
          window.RES.setScan(scan);
          window.PROJECT.mappingChanged();
        }
      }
      await wait(500);
      let block = null;
      let hit = null;
      const asset = ${JSON.stringify(assetSpec || '')};
      if (asset) {
        const parts = asset.split(':');
        const kind = parts.shift();
        if (kind === 'bg') {
          block = { id: '_asset_bg', type: 'bg', data: { id: parts[0] } };
        } else if (kind === 'cg') {
          block = { id: '_asset_cg', type: 'cg', data: { name: parts.join(':') } };
        } else if (kind === 'sprite') {
          const lv = parts[4] || '1';
          block = {
            id: '_asset_sprite',
            type: 'bs',
            data: {
              cha: parts[0],
              pose: parts[1] || '1',
              cloth: parts[2] || '0',
              face: parts[3] || '0',
              l: lv,
              pos: 'm',
              z: '1600',
              x: '0',
              y: '0',
              lyr: '1',
            },
          };
        } else {
          return { error: '不支持的 asset 类型：' + kind };
        }
        const scene = { id: '_asset', title: 'asset', blocks: [block] };
        hit = { scene, block };
      } else if (${JSON.stringify(blockId || '')}) {
        hit = listOfBlock(${JSON.stringify(blockId || '')});
        block = hit && hit.list.find((b) => b.id === ${JSON.stringify(blockId || '')});
      } else {
        const scene = ${JSON.stringify(sceneId || '')};
        outer: for (const ch of CHAPTERS) {
          for (const sc of ch.scenes || []) {
            if (String(sc.id) === String(scene)) {
              const all = [];
              const walk = (list) => (list || []).forEach((b) => { all.push({ scene: sc, block: b }); walk(b.children); });
              walk(sc.blocks);
              if (all.length) { hit = all[all.length - 1]; block = hit.block; }
              break outer;
            }
          }
        }
      }
      if (!block) return { error: '找不到块或场景：' + ${JSON.stringify(target || '')} };
      const scene = hit.scene;
      const st = stageState(scene, block, { bulk: true });
      const card = stageCard(scene, block, st);
      const appEl = document.querySelector('.app');
      if (appEl) appEl.remove();
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
      const host = document.createElement('div');
      host.className = 'preview__stage';
      host.style.cssText = 'position:fixed;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;background:#000';
      document.body.appendChild(host);
      card.style.width = '100%';
      card.style.height = '100%';
      card.style.aspectRatio = 'auto';
      card.style.border = '0';
      card.style.borderRadius = '0';
      host.appendChild(card);
      if (typeof hydrateSpriteImages === 'function') await hydrateSpriteImages(host);
      if (typeof hydrateSpriteCanvases === 'function') await hydrateSpriteCanvases(host);
      await new Promise((r) => setTimeout(r, 300));
      return {
        ok: true,
        blockId: block.id,
        sceneId: scene.id,
        asset: asset || null,
        width: ${width},
        height: ${height},
        rect: { x: 0, y: 0, width: ${width}, height: ${height} },
        revision: ${JSON.stringify(rev)},
        warnings: (viewOf(block) && viewOf(block).warn) ? ['block-warn'] : [],
      };
    })()`);

    if (!info || info.error) {
      fail(info && info.error || '渲染页面没有返回结果', info);
      return;
    }
    win.webContents.invalidate();
    win.setPosition(-10000, -10000);
    win.showInactive();
    await new Promise((r) => setTimeout(r, 250));
    const image = await win.webContents.capturePage(info.rect);
    const png = image.resize({ width, quality: 'best' }).toPNG();
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, png);
    win.destroy();
    writeResult(Object.assign({}, info, { png: outFile, width, height }));
    app.quit();
  } catch (err) {
    fail(String((err && err.message) || err), { stack: err && err.stack });
  }
});
