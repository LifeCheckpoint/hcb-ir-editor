'use strict';

const { BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function render(opts) {
  const projectText = fs.readFileSync(opts.projectFile, 'utf8');
  const project = JSON.parse(projectText);
  const revision = 'sha256:' + crypto.createHash('sha256').update(projectText).digest('hex').slice(0, 16);
  const width = Math.max(320, Math.min(1920, Number(opts.width) || 1280));
  const height = Math.round((width * 9) / 16);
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
  await wait(500);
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
    const asset = ${JSON.stringify(opts.asset || '')};
    if (asset) {
      const parts = asset.split(':');
      const kind = parts.shift();
      if (kind === 'bg') block = { id: '_asset_bg', type: 'bg', data: { id: parts[0] } };
      else if (kind === 'cg') block = { id: '_asset_cg', type: 'cg', data: { name: parts.join(':') } };
      else if (kind === 'sprite') block = { id: '_asset_sprite', type: 'bs', data: {
        cha: parts[0], pose: parts[1] || '1', cloth: parts[2] || '0', face: parts[3] || '0',
        l: parts[4] || '1', pos: 'm', z: '1600', x: '0', y: '0', lyr: '1'
      }};
      else return { error: '不支持的 asset 类型：' + kind };
      const scene = { id: '_asset', title: 'asset', blocks: [block] };
      hit = { scene, block };
    } else if (${JSON.stringify(opts.blockId || '')}) {
      hit = listOfBlock(${JSON.stringify(opts.blockId || '')});
      block = hit && hit.list.find((b) => b.id === ${JSON.stringify(opts.blockId || '')});
    } else {
      const sceneId = ${JSON.stringify(opts.sceneId || '')};
      outer: for (const ch of CHAPTERS) {
        for (const sc of ch.scenes || []) {
          if (String(sc.id) === String(sceneId)) {
            const all = [];
            const walk = (list) => (list || []).forEach((b) => { all.push({ scene: sc, block: b }); walk(b.children); });
            walk(sc.blocks);
            if (all.length) { hit = all[all.length - 1]; block = hit.block; }
            break outer;
          }
        }
      }
    }
    if (!block) return { error: '找不到块或场景：' + ${JSON.stringify(opts.blockId || opts.sceneId || opts.asset || '')} };
    const scene = hit.scene;
    const card = stageCard(scene, block, stageState(scene, block, { bulk: true }));
    const appEl = document.querySelector('.app');
    if (appEl) appEl.remove();
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
    const host = document.createElement('div');
    host.className = 'preview__stage';
    host.style.cssText = 'position:fixed;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;background:#000';
    document.body.appendChild(host);
    card.style.cssText += ';width:100%;height:100%;aspect-ratio:auto;border:0;border-radius:0';
    host.appendChild(card);
    if (typeof hydrateSpriteImages === 'function') await hydrateSpriteImages(host);
    if (typeof hydrateSpriteCanvases === 'function') await hydrateSpriteCanvases(host);
    await wait(300);
    return {
      ok: true,
      blockId: block.id,
      sceneId: scene.id,
      asset: asset || null,
      revision: ${JSON.stringify(revision)},
      warnings: (viewOf(block) && viewOf(block).warn) ? ['block-warn'] : [],
    };
  })()`);
  if (!info || info.error) {
    win.destroy();
    throw new Error((info && info.error) || '渲染页面没有返回结果');
  }
  win.webContents.invalidate();
  win.setPosition(-10000, -10000);
  win.showInactive();
  await wait(250);
  const image = await win.webContents.capturePage({ x: 0, y: 0, width, height });
  const png = image.resize({ width, quality: 'best' }).toPNG();
  fs.mkdirSync(path.dirname(path.resolve(opts.outFile)), { recursive: true });
  fs.writeFileSync(opts.outFile, png);
  win.destroy();
  return Object.assign({}, info, { png: opts.outFile, width, height });
}

module.exports = { render };
