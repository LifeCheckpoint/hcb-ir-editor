#!/usr/bin/env node
'use strict';

/*
 * 给 portable 版做一个 Agent 用的独立压缩包。
 *
 * portable 单文件启动器会把应用交给临时目录后立即返回，不能承接 CLI 的
 * stdio/退出码；所以压缩包里放的是同一次构建产出的 win-unpacked 目录，
 * 它能直接运行 hcb.cmd，也仍然是免安装的绿色目录。
 *
 * 包内只放 Agent 真正需要的东西：
 *   - win-unpacked（hcb-ir-editor.exe + resources + dll）
 *   - hcb.cmd（--agent 启动器）
 *   - agent/skill/...（文档）
 *   - README.md
 *
 * 作为 electron-builder 的 afterAllArtifactBuild 钩子时，只处理
 * portable artifact；只构建 nsis 时什么也不做。
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.4.0';
  } catch (_) {
    return '0.4.0';
  }
}

function artifactList(buildResult) {
  if (!buildResult) return [];
  const paths = buildResult.artifactPaths || buildResult.artifacts || [];
  return (Array.isArray(paths) ? paths : [paths]).filter((p) => typeof p === 'string');
}

function findPortable(paths) {
  return paths.find((p) => /-portable\.exe$/i.test(p) && fs.existsSync(p)) || '';
}

function quotePs(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function zipDirectory(stage, zip) {
  const script = [
    '$ErrorActionPreference = "Stop"',
    'Compress-Archive -Path ' + quotePs(path.join(stage, '*')) + ' -DestinationPath ' + quotePs(zip) + ' -Force',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'inherit',
    windowsHide: true,
  });
}

function writeReadme(target, version) {
  const text = `# hcb-ir-editor Agent kit ${version}

这个目录是给 Agent 用的免安装包，不需要另装 Node 或 Electron。

## 入口

\`\`\`bat
hcb.cmd docs --json
hcb.cmd outline project.hcbproj --json
\`\`\`

\`hcb.cmd\` 会调用同目录的 \`hcb-ir-editor.exe --agent\`；参数通过环境变量
\`HCB_AGENT_ARGS\` 传递，避免路径里的冒号被 Electron 当成协议参数。

## 常用流程

\`\`\`text
hcb.cmd outline project.hcbproj --json
hcb.cmd project project.hcbproj configure --root "D:/game" --mapping mapping.toml --json
hcb.cmd mapping project.hcbproj refresh --json
hcb.cmd mapping project.hcbproj check --json
hcb.cmd scene project.hcbproj --id s04 --json
hcb.cmd apply project.hcbproj --patch patch.json --dry-run --json
hcb.cmd apply project.hcbproj --patch patch.json --json
hcb.cmd render project.hcbproj --block b-123 --out preview.png --json
\`\`\`

文档和命令参考在 \`agent/skill/\`。Agent 读取文档、查看 PNG 仍使用宿主已有的
文件/图片工具，CLI 不重复提供 read_file / view_image。
`;
  fs.writeFileSync(target, text, 'utf8');
}

function createKit(portable, options) {
  const version = (options && options.version) || readVersion();
  const outDir = path.dirname(portable);
  const unpacked = path.join(outDir, 'win-unpacked');
  if (!fs.existsSync(path.join(unpacked, 'hcb-ir-editor.exe'))) {
    throw new Error('找不到 win-unpacked：' + unpacked);
  }
  if (!fs.existsSync(path.join(unpacked, 'resources', 'agent', 'cli', 'bin', 'hcb.cjs'))) {
    throw new Error('win-unpacked 不包含 Agent resources；请用当前 electron-builder 构建：' + unpacked);
  }
  if (!fs.existsSync(path.join(unpacked, 'resources', 'agent', 'cli', 'src', 'app', 'project-settings.js'))) {
    throw new Error('Agent resources 缺少 project-settings.js；请重新构建：' + unpacked);
  }
  const name = `hcb-ir-editor-${version}-agent-kit`;
  const zip = path.join(outDir, name + '.zip');
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'hcb-agent-kit-'));

  try {
    fs.cpSync(unpacked, stage, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'build', 'hcb.cmd'), path.join(stage, 'hcb.cmd'));

    const skillSource = path.join(ROOT, 'skills', 'hcb-ir-editor');
    const skillTarget = path.join(stage, 'agent', 'skill');
    fs.mkdirSync(path.dirname(skillTarget), { recursive: true });
    fs.cpSync(skillSource, skillTarget, { recursive: true });

    writeReadme(path.join(stage, 'README.md'), version);
    try {
      fs.rmSync(zip, { force: true });
    } catch (_) {}
    zipDirectory(stage, zip);

    const size = fs.statSync(zip).size;
    if (!size) throw new Error('生成的压缩包为空：' + zip);
    console.log(`agent kit: ${zip} (${(size / 1024 / 1024).toFixed(1)} MB)`);
    return zip;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

async function afterAllArtifactBuild(buildResult) {
  const portable = findPortable(artifactList(buildResult));
  if (!portable) {
    console.log('agent kit: 没有 portable artifact，跳过');
    return [];
  }
  return [createKit(portable)];
}

module.exports = afterAllArtifactBuild;

if (require.main === module) {
  const explicit = process.argv[2];
  let portable = explicit ? path.resolve(explicit) : '';
  if (!portable) {
    const dist = path.join(ROOT, 'dist');
    const candidates = (fs.existsSync(dist) ? fs.readdirSync(dist) : [])
      .filter((n) => /-portable\.exe$/i.test(n))
      .map((n) => path.join(dist, n))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    portable = candidates[0] || '';
  }
  if (!portable || !fs.existsSync(portable)) {
    console.error('找不到 portable exe；可传入路径：node tools/pack-agent-kit.cjs <portable.exe>');
    process.exit(1);
  }
  createKit(portable);
}
