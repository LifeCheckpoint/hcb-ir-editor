#!/usr/bin/env node
'use strict';

/*
 * hcb — hcb-ir-editor 的 Agent CLI
 *
 * 设计原则：
 * - 不重复 read_file / write_file / view_image；Agent 用宿主已有工具读文档和看 PNG。
 * - 只提供编辑器语义：outline / scene / find / apply / validate / render。
 * - 输出以 JSON 为主，PNG 只写文件；错误走 stderr + 非零退出码。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const toml = require('@iarna/toml');
const { spawnSync } = require('node:child_process');
const { scanDirectory } = require(path.join(__dirname, '..', 'electron', 'scan.js'));

const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'src', 'dsl.js'));
const { loadEditorTypes, blockCode, blockSummary, blockWarn } = require(path.join(ROOT, 'tools', 'hcb-types.cjs'));

const TYPES = loadEditorTypes();
const HCB_DSL = globalThis.HCB_DSL;
let idSeq = 900;
let mappingApi = null;
let settingsApi = null;

/* 复用编辑器的设置默认值/归一化，CLI 不复制一套范围规则。 */
function getSettingsApi() {
  if (settingsApi) return settingsApi;
  const settingsFile = path.join(ROOT, 'src', 'app', 'project-settings.js');
  let code;
  try {
    code = fs.readFileSync(settingsFile, 'utf8');
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '缺少项目设置模块；请重新构建 Agent kit', {
      file: settingsFile,
      error: String(err.message || err),
    });
  }
  const context = {
    console,
    document: {
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener() {},
      removeEventListener() {},
      createElement() {
        return {};
      },
      body: { appendChild() {} },
    },
    localStorage: { getItem: () => null, setItem() {} },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(
    code +
      '\n;globalThis.__PS = { defaults: () => cloneProjectSettings(PROJECT_SETTINGS_DEFAULT), normalize: normalizeProjectSettings };',
    context,
    { filename: 'project-settings-vm.js' }
  );
  settingsApi = context.__PS;
  return settingsApi;
}

/* 复用编辑器自己的映射表归一化/校验，避免 CLI 和界面各有一套规则。 */
function getMappingApi() {
  if (mappingApi) return mappingApi;
  const code = fs.readFileSync(path.join(ROOT, 'src', 'mapping.js'), 'utf8');
  const context = { console };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(code, context, { filename: 'mapping-vm.js' });
  mappingApi = context.MAPPING;
  return mappingApi;
}

function mappingCounts(data) {
  const value = data || {};
  const count = (name) => (Array.isArray(value[name]) ? value[name].length : value[name] == null ? 0 : 1);
  return {
    characters: count('character'),
    sprites: count('sprite'),
    bg: count('bg'),
    cg: count('cg'),
    bgm: count('bgm'),
    se: count('se'),
    voice: count('voice'),
  };
}

function mappingFileInfo(project) {
  const m = project.data.mapping;
  const data = m && m.data;
  const source = m && m.path ? (path.isAbsolute(m.path) ? m.path : path.resolve(path.dirname(project.file), m.path)) : '';
  let fileExists = false;
  let stale = false;
  if (source) {
    try {
      fileExists = fs.statSync(source).isFile();
    } catch (_) {}
  }
  if (fileExists) {
    try {
      stale = fs.readFileSync(source, 'utf8') !== (m.raw || '');
    } catch (_) {}
  }
  return {
    name: (m && m.name) || '',
    path: source,
    hasData: !!data,
    counts: mappingCounts(data),
    fileExists,
    stale,
  };
}

function readMappingFile(file) {
  const source = path.resolve(file);
  let raw;
  try {
    raw = fs.readFileSync(source, 'utf8');
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '读不到映射表：' + source, { error: String(err.message || err) });
  }
  let data;
  try {
    data = toml.parse(raw);
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '映射表 TOML 解析失败：' + source, { error: String(err.message || err) });
  }
  try {
    getMappingApi().load({ data });
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '映射表校验失败：' + source, { error: String(err.message || err) });
  }
  return {
    name: path.basename(source).replace(/\.toml$/i, ''),
    path: source,
    raw,
    data,
  };
}

function writeProject(project, data, dryRun) {
  const text = JSON.stringify(data, null, 2) + '\n';
  if (!dryRun) {
    const tmp = project.file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, project.file);
  }
  return { text, revision: revision(text) };
}

function writeNewProject(file, data, dryRun, force) {
  const target = path.resolve(file);
  if (fs.existsSync(target) && !force) {
    fail(EXIT.BAD_PROJECT, '项目已经存在；换一个路径，或显式加 --force 覆盖', { file: target });
  }
  const text = JSON.stringify(data, null, 2) + '\n';
  if (!dryRun) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = target + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, target);
  }
  return { text, revision: revision(text), file: target };
}

const EXIT = { OK: 0, USAGE: 2, BAD_PROJECT: 3, BAD_PATCH: 4, STALE: 5, RENDER: 6 };

function usage() {
  return `hcb — hcb-ir-editor Agent CLI

用法：
  hcb outline <project.hcbproj> [--json]
  hcb scene <project.hcbproj> --id <sceneId> [--data] [--limit 200] [--cursor 0] [--json]
  hcb find <project.hcbproj> [--type dia] [--text 关键词] [--speaker 名字] [--limit 50] [--json]

  hcb apply <project.hcbproj> --patch <patch.json|-> [--dry-run] [--json]
  hcb validate <project.hcbproj> [--json]
  hcb project <project.hcbproj> configure [--root <gameDir>] [--mapping <mapping.toml>] [--dry-run] [--json]
  hcb project init <project.hcbproj> [--root <gameDir>] [--mapping <mapping.toml>] [--title <章节名>] [--scene <场景名>] [--label <标签>] [--force] [--dry-run] [--json]
  hcb init <project.hcbproj> [--root <gameDir>] [--mapping <mapping.toml>] [--title <章节名>] [--scene <场景名>] [--label <标签>] [--force] [--dry-run] [--json]
  hcb import <script.txt|-> --out <project.hcbproj> [--root <gameDir>] [--mapping <mapping.toml>] [--title <章节名>] [--encoding auto|utf-8|gbk|shift_jis|utf-16le] [--force] [--dry-run] [--json]
  hcb chapter add <project.hcbproj> [--title <章节名>] [--id <chapterId>] [--scene <场景名>] [--label <标签>] [--no-label] [--dry-run] [--json]
  hcb scene add <project.hcbproj> [--chapter <chapterId>] [--title <场景名>] [--id <sceneId>] [--no <Sxx>] [--after <sceneId>] [--label <标签>] [--no-label] [--dry-run] [--json]
  hcb settings get <project.hcbproj> [--json]
  hcb settings set <project.hcbproj> --set <key>=<value> [--set <key>=<value> ...] [--dry-run] [--json]
  hcb mapping <project.hcbproj> refresh [--dry-run] [--json]
  hcb mapping <project.hcbproj> check [--assets] [--json]
  hcb assets <project.hcbproj> list --kind bg|cg|sprite [--limit 100] [--json]
  hcb assets <project.hcbproj> inspect <bg:id|cg:name|sprite:cha:pose:cloth> [--json]
  hcb assets scan <project.hcbproj> [--kind sprite|bg|cg|ui|audio|voice|all] [--query <text>] [--limit 200] [--cursor 0] [--json]
  hcb render <project.hcbproj> --block <blockId> --out <preview.png> [--width 1280] [--json]
  hcb render <project.hcbproj> --scene <sceneId> --out <preview.png> [--width 1280] [--json]
  hcb render <project.hcbproj> --asset bg:500|cg:CG01|sprite:3:1:0 --out <preview.png> [--json]
  hcb docs [--json]

说明：
  - project 是 .hcbproj；patch 是 JSON，格式见 skills/hcb-ir-editor/references/patch.md
  - 写入是 tmp + rename 原子替换；apply 失败不会改文件
  - revision 是项目文件内容的 sha256；patch 里可带 baseRevision 防覆盖
  - project init / import 默认不覆盖已有文件；显式 --force 才覆盖
  - assets scan 读原始归档条目，不依赖映射表；映射表命令只读映射
  - render 会调用隐藏 Electron 渲染，输出 PNG 和 JSON 元数据
`;
}

function fail(code, message, extra) {
  const payload = Object.assign({ ok: false, code, message }, extra || {});
  process.stderr.write(JSON.stringify(payload) + '\n');
  process.exit(code);
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      args._.push(a);
      continue;
    }
    const key = a.slice(2);
    if (key === 'json' || key === 'dry-run' || key === 'data' || key === 'help' || key === 'assets' ||
        key === 'force' || key === 'no-label') {
      args[key] = true;
      continue;
    }
    if (key === 'set') {
      if (!Array.isArray(args.set)) args.set = [];
      if (i + 1 >= argv.length) fail(EXIT.USAGE, `参数 ${a} 缺少值`);
      args.set.push(argv[++i]);
      continue;
    }
    if (i + 1 >= argv.length) fail(EXIT.USAGE, `参数 ${a} 缺少值`);
    args[key] = argv[++i];
  }
  return args;
}

function readJson(file, code, label) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    fail(code, `读不到${label}：${file}`, { error: String(err.message || err) });
  }
  try {
    return { data: JSON.parse(text), text, file };
  } catch (err) {
    fail(code, `${label}不是合法 JSON：${file}`, { error: String(err.message || err) });
  }
}

function revision(text) {
  return 'sha256:' + crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function loadProject(file) {
  const loaded = readJson(file, EXIT.BAD_PROJECT, '项目');
  const data = loaded.data;
  if (!data || data.format !== 'hcb-ir/project') fail(EXIT.BAD_PROJECT, '不是 hcb-ir/project 项目文件');
  if (!data.story || !Array.isArray(data.story.chapters)) fail(EXIT.BAD_PROJECT, '项目里没有 story.chapters');
  return { data, text: loaded.text, file, rev: revision(loaded.text) };
}

function walkBlocks(list, scene, chapter, out) {
  (list || []).forEach((block) => {
    out.push({ block, scene, chapter, list });
    if (block.children) walkBlocks(block.children, scene, chapter, out);
  });
  return out;
}

function allBlocks(project) {
  const out = [];
  (project.data.story.chapters || []).forEach((chapter) => {
    (chapter.scenes || []).forEach((scene) => walkBlocks(scene.blocks, scene, chapter, out));
  });
  return out;
}

function findScene(project, id) {
  let hit = null;
  (project.data.story.chapters || []).forEach((chapter) => {
    (chapter.scenes || []).forEach((scene) => {
      if (String(scene.id) === String(id)) hit = { chapter, scene };
    });
  });
  return hit;
}

function findBlock(project, id) {
  return allBlocks(project).find((item) => String(item.block.id) === String(id)) || null;
}

function refreshIdSeq(project) {
  idSeq = 900;
  allBlocks(project).forEach(({ block }) => {
    const m = /^b-(\d+)$/.exec(String(block.id || ''));
    if (m) idSeq = Math.max(idSeq, Number(m[1]));
  });
}

function nextBlockId() {
  idSeq += 1;
  return 'b-' + idSeq;
}

function codeOf(block) {
  const lines = blockCode(TYPES, block);
  return lines && lines.length ? lines : null;
}

function parseDslLines(text) {
  const parsed = HCB_DSL.parse(String(text || ''), { split: false });
  const blocks = [];
  (parsed.sections || []).forEach((section) => (section.blocks || []).forEach((b) => blocks.push(b)));
  return blocks;
}

function validateBlock(block) {
  const diagnostics = [];
  const lines = codeOf(block);
  if (!lines) {
    diagnostics.push({ severity: 'error', code: 'no-code', message: `块 ${block.id} 没有 DSL 生成器` });
    return diagnostics;
  }
  if (block.type === 'note') return diagnostics;
  const parsed = parseDslLines(lines.join('\n'));
  if (!parsed.length) {
    diagnostics.push({ severity: 'error', code: 'unparsed', blockId: block.id, message: 'DSL 解析不到块' });
  } else if (parsed.length !== 1) {
    diagnostics.push({ severity: 'error', code: 'multi-line', blockId: block.id, message: '一个块生成了多行 DSL' });
  } else if (parsed[0].type !== block.type) {
    diagnostics.push({
      severity: 'error',
      code: 'type-mismatch',
      blockId: block.id,
      message: `块类型 ${block.type} 解析成 ${parsed[0].type}`,
    });
  }
  if (blockWarn(TYPES, block)) {
    diagnostics.push({ severity: 'warn', code: 'warn', blockId: block.id, message: '块参数不完整' });
  }
  return diagnostics;
}

function outline(project) {
  const chapters = (project.data.story.chapters || []).map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    scenes: (chapter.scenes || []).map((scene) => {
      const counts = {};
      const blocks = walkBlocks(scene.blocks, scene, chapter, []);
      blocks.forEach(({ block }) => {
        counts[block.type] = (counts[block.type] || 0) + 1;
      });
      return {
        id: scene.id,
        title: scene.title,
        blocks: blocks.length,
        types: counts,
      };
    }),
  }));
  const items = allBlocks(project);
  const diagnostics = items.flatMap(({ block }) => validateBlock(block));
  const root = (project.data.game && project.data.game.root) || '';
  const mapping = mappingFileInfo(project);
  return {
    ok: true,
    project: path.basename(project.file),
    revision: project.rev,
    gameRoot: root,
    game: {
      root,
      exists: root ? fs.existsSync(root) : false,
    },
    hasMapping: mapping.hasData && Object.values(mapping.counts).some((n) => n > 0),
    mapping: {
      name: mapping.name,
      path: mapping.path,
      hasData: mapping.hasData,
      counts: mapping.counts,
      fileExists: mapping.fileExists,
      stale: mapping.stale,
    },
    chapters,
    counts: {
      chapters: chapters.length,
      scenes: chapters.reduce((n, c) => n + c.scenes.length, 0),
      blocks: items.length,
    },
    warnings: diagnostics.filter((d) => d.severity !== 'error').length,
    errors: diagnostics.filter((d) => d.severity === 'error').length,
  };
}

function speakerMap(items) {
  const map = new Map();
  let speaker = '';
  let scene = null;
  items.forEach((item) => {
    if (item.scene !== scene) {
      scene = item.scene;
      speaker = '';
    }
    const block = item.block;
    if (block.type === 'cha') speaker = (block.data && (block.data.show || block.data.name)) || '';
    else if (block.type === 'dia') {
      map.set(block.id, speaker);
      speaker = '';
    }
  });
  return map;
}

function scenePayload(project, sceneId, opts) {
  const hit = findScene(project, sceneId);
  if (!hit) {
    const ids = [];
    (project.data.story.chapters || []).forEach((c) => (c.scenes || []).forEach((s) => ids.push(s.id)));
    fail(EXIT.BAD_PROJECT, `找不到场景 ${sceneId}`, { available: ids });
  }
  const source = opts.source || hit.scene.blocks;
  const items = [];
  walkBlocks(source, hit.scene, hit.chapter, items);
  const speakers = speakerMap(items);
  const limit = Math.max(1, Math.min(1000, Number(opts.limit) || 200));
  const cursor = Math.max(0, Number(opts.cursor) || 0);
  const slice = items.slice(cursor, cursor + limit);
  const blocks = slice.map(({ block }) => {
    const out = {
      id: block.id,
      type: block.type,
      dsl: (codeOf(block) || []).join('\n'),
      summary: blockSummary(TYPES, block),
    };
    if (speakers.has(block.id)) out.speaker = speakers.get(block.id);
    if (block.type === 'cha') out.speaker = (block.data && (block.data.show || block.data.name)) || '';
    if (opts.data) out.data = block.data || {};
    if (block.extra && block.extra.length) out.extra = block.extra;
    if (blockWarn(TYPES, block)) out.warn = true;
    return out;
  });
  const next = cursor + slice.length < items.length ? String(cursor + slice.length) : null;
  return {
    ok: true,
    revision: project.rev,
    chapter: { id: hit.chapter.id, title: hit.chapter.title },
    scene: { id: hit.scene.id, title: hit.scene.title },
    total: items.length,
    cursor,
    nextCursor: next,
    blocks,
  };
}

function matches(block, args, speaker) {
  if (args.type && String(block.type) !== String(args.type)) return false;
  const dsl = (codeOf(block) || []).join(' ');
  const summary = blockSummary(TYPES, block);
  if (args.text && !(dsl + ' ' + summary).includes(args.text)) return false;
  if (args.speaker && !['dia', 'cha'].includes(block.type)) return false;
  if (args.speaker && !(speaker + ' ' + summary + ' ' + dsl).includes(args.speaker)) return false;
  return true;
}

function findCommand(project, args) {
  const limit = Math.max(1, Math.min(200, Number(args.limit) || 50));
  const items = allBlocks(project);
  const speakers = speakerMap(items);
  const out = [];
  items.forEach((item) => {
    if (out.length >= limit) return;
    const speaker = speakers.get(item.block.id) || (item.block.type === 'cha'
      ? (item.block.data && (item.block.data.show || item.block.data.name)) || ''
      : '');
    if (!matches(item.block, args, speaker)) return;
    out.push({
      id: item.block.id,
      sceneId: item.scene.id,
      sceneTitle: item.scene.title,
      type: item.block.type,
      dsl: (codeOf(item.block) || []).join('\n'),
      summary: blockSummary(TYPES, item.block),
      speaker,
    });
  });
  return { ok: true, revision: project.rev, total: out.length, matches: out };
}

function mappingDiagnostics(project) {
  const diagnostics = [];
  const info = mappingFileInfo(project);
  const m = project.data.mapping;
  const root = project.data.game && project.data.game.root;
  if (!root) {
    diagnostics.push({ severity: 'warn', code: 'game-root-missing', message: '项目没有 game.root，资源无法解析' });
  } else if (!fs.existsSync(root)) {
    diagnostics.push({ severity: 'warn', code: 'game-root-missing', message: 'game.root 不存在：' + root });
  }
  if (!m || !info.hasData) {
    diagnostics.push({ severity: 'warn', code: 'mapping-missing', message: '项目没有映射表，资源和说话人只能按默认约定解析' });
    return diagnostics;
  }
  if (!info.path) {
    diagnostics.push({ severity: 'warn', code: 'mapping-path-missing', message: '映射表没有 source path，无法检查是否过期' });
  } else if (!info.fileExists) {
    diagnostics.push({ severity: 'warn', code: 'mapping-file-missing', message: '映射表源文件不存在：' + info.path });
  } else if (info.stale) {
    diagnostics.push({ severity: 'warn', code: 'mapping-stale', message: '映射表源文件已变化，项目快照是旧的；运行 mapping refresh' });
  }
  try {
    getMappingApi().load({ data: m.data });
  } catch (err) {
    diagnostics.push({ severity: 'error', code: 'mapping-invalid', message: String(err.message || err) });
  }
  return diagnostics;
}

function validate(project) {
  const diagnostics = mappingDiagnostics(project);
  const seen = new Set();
  allBlocks(project).forEach(({ block, scene }) => {
    if (seen.has(block.id)) {
      diagnostics.push({ severity: 'error', code: 'duplicate-id', blockId: block.id, message: '重复块 ID' });
    }
    seen.add(block.id);
    validateBlock(block).forEach((d) => diagnostics.push(Object.assign({ sceneId: scene.id }, d)));
  });
  return {
    ok: !diagnostics.some((d) => d.severity === 'error'),
    revision: project.rev,
    counts: {
      errors: diagnostics.filter((d) => d.severity === 'error').length,
      warnings: diagnostics.filter((d) => d.severity === 'warn').length,
    },
    diagnostics,
  };
}

function ensureBaseRevision(project, args) {
  const expected = args['base-revision'];
  if (expected && expected !== project.rev) {
    fail(EXIT.STALE, 'baseRevision 和当前项目不一致，请重新读取', {
      expected,
      actual: project.rev,
    });
  }
}

function projectConfigure(project, args) {
  if (!args.root && !args.mapping) fail(EXIT.USAGE, 'project configure 需要 --root 或 --mapping');
  ensureBaseRevision(project, args);
  const working = JSON.parse(JSON.stringify(project.data));
  const changed = [];
  if (args.root) {
    working.game = working.game || {};
    working.game.root = path.resolve(args.root);
    changed.push('game.root');
  }
  if (args.mapping) {
    working.mapping = readMappingFile(args.mapping);
    changed.push('mapping');
  }
  const saved = writeProject(project, working, args['dry-run']);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    revision: saved.revision,
    changed,
    game: {
      root: (working.game && working.game.root) || '',
    },
    mapping: working.mapping ? {
      name: working.mapping.name || '',
      path: working.mapping.path || '',
      counts: mappingCounts(working.mapping.data),
    } : null,
  };
}

function projectInitCommand(args, explicitFile) {
  const file = explicitFile || args._[2];
  if (!file) fail(EXIT.USAGE, 'project init 需要 project.hcbproj');
  const target = path.resolve(file);
  if (fs.existsSync(target) && !args.force) {
    fail(EXIT.BAD_PROJECT, '项目已经存在；换一个路径，或显式加 --force 覆盖', { file: target });
  }
  const title = args.title || '未命名章节';
  const sceneTitle = args.scene || 'S01 开头';
  const label = args.label || 'start';
  const settings = getSettingsApi().defaults();
  const data = {
    format: 'hcb-ir/project',
    version: 2,
    game: { root: args.root ? path.resolve(args.root) : '' },
    settings,
    story: {
      chapters: [
        {
          id: 'ch-1',
          no: '01',
          title,
          route: '',
          status: 'wip',
          scenes: [
            {
              id: 's-1',
              no: 'S01',
              title: sceneTitle,
              where: '',
              blocks: [{ id: 'b-1', type: 'label', data: { name: label } }],
            },
          ],
        },
      ],
    },
    bindings: [],
    ui: {},
  };
  if (args.mapping) data.mapping = readMappingFile(args.mapping);
  const saved = writeNewProject(target, data, args['dry-run'], args.force);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    project: saved.file,
    revision: saved.revision,
    chapter: { id: 'ch-1', title },
    scene: { id: 's-1', title: sceneTitle },
    block: { id: 'b-1', type: 'label', name: label },
    game: { root: data.game.root },
    mapping: data.mapping
      ? { name: data.mapping.name, path: data.mapping.path, counts: mappingCounts(data.mapping.data) }
      : null,
  };
}

function bindingsFromSections(sections) {
  const out = [];
  const seen = new Set();
  (sections || []).forEach((section) =>
    (section.blocks || []).forEach((block) => {
      const d = block.data || {};
      if (block.type === 'bgload' && d.id !== '' && d.id != null && !seen.has('bg:' + d.id)) {
        seen.add('bg:' + d.id);
        out.push({ name: d.name || d.file || '背景 ' + d.id, call: '[bg,' + d.id + ']', note: '' });
      } else if (block.type === 'cgload' && d.name && !seen.has('cg:' + d.name)) {
        seen.add('cg:' + d.name);
        out.push({ name: d.name, call: '[cg,' + d.name + ']', note: '' });
      }
    })
  );
  return out;
}

function usedStoryIds(project) {
  const ids = new Set();
  const walk = (blocks) => {
    (blocks || []).forEach((block) => {
      ids.add(String(block.id));
      if (block.children) walk(block.children);
    });
  };
  (project.data.story.chapters || []).forEach((chapter) => {
    ids.add(String(chapter.id));
    (chapter.scenes || []).forEach((scene) => {
      ids.add(String(scene.id));
      walk(scene.blocks);
    });
  });
  return ids;
}

function uniqueId(prefix, used) {
  let n = 1;
  while (used.has(prefix + '-' + n)) n += 1;
  const id = prefix + '-' + n;
  used.add(id);
  return id;
}

function importBlocks(list, used) {
  return (list || []).map((src) => {
    const block = { id: uniqueId('b', used), type: src.type, data: JSON.parse(JSON.stringify(src.data || {})) };
    if (src.extra && src.extra.length) block.extra = src.extra.slice();
    if (src.children && src.children.length) block.children = importBlocks(src.children, used);
    return block;
  });
}

function importCommand(args) {
  const source = args._[1];
  const out = args.out;
  if (!source || !out) fail(EXIT.USAGE, 'import 需要 <script.txt|-> 和 --out <project.hcbproj>');
  const target = path.resolve(out);
  if (fs.existsSync(target) && !args.force) {
    fail(EXIT.BAD_PROJECT, '输出项目已经存在；换一个路径，或显式加 --force 覆盖', { file: target });
  }
  let buf;
  try {
    buf = source === '-' ? fs.readFileSync(0) : fs.readFileSync(path.resolve(source));
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '读不到脚本：' + source, { error: String(err.message || err) });
  }
  const decoded = HCB_DSL.decode(buf, args.encoding || 'auto');
  if (decoded.error) fail(EXIT.BAD_PROJECT, decoded.error, { encoding: args.encoding || 'auto' });
  const parsed = HCB_DSL.parse(decoded.text);
  const hasKnownBlock = parsed.sections.some((section) =>
    (section.blocks || []).some((block) => block.type !== 'custom' && block.type !== 'note')
  );
  if (!parsed.sections.length || !parsed.stats.blocks || !hasKnownBlock) {
    fail(EXIT.BAD_PROJECT, '脚本里没有识别到已知块；编译后的 .hcb 请用编辑器导入，CLI import 只收 DSL/文本', {
      encoding: decoded.encoding,
      stats: parsed.stats,
    });
  }

  const used = new Set();
  const chapterId = uniqueId('ch', used);
  const title = args.title || (source === '-' ? '导入的脚本' : path.basename(source, path.extname(source)));
  const scenes = parsed.sections.map((section, i) => {
    const sceneId = uniqueId('s', used);
    const blocks = importBlocks(section.blocks, used);
    const sceneTitle = section.title || section.label || 'S' + String(i + 1).padStart(2, '0');
    return {
      id: sceneId,
      no: 'S' + String(i + 1).padStart(2, '0'),
      title: sceneTitle,
      where: '',
      blocks,
    };
  });
  const data = {
    format: 'hcb-ir/project',
    version: 2,
    game: { root: args.root ? path.resolve(args.root) : '' },
    settings: getSettingsApi().defaults(),
    story: {
      chapters: [
        {
          id: chapterId,
          no: '01',
          title,
          route: '导入',
          status: 'wip',
          scenes,
        },
      ],
    },
    bindings: bindingsFromSections(parsed.sections),
    ui: {},
  };
  if (args.mapping) data.mapping = readMappingFile(args.mapping);
  const saved = writeNewProject(target, data, args['dry-run'], args.force);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    project: saved.file,
    revision: saved.revision,
    encoding: decoded.encoding || '',
    stats: parsed.stats,
    chapter: { id: chapterId, title },
    scenes: scenes.map((s) => ({ id: s.id, title: s.title, blocks: s.blocks.length })),
    blockCount: scenes.reduce((n, s) => n + s.blocks.length, 0),
    bindings: data.bindings.length,
    game: { root: data.game.root },
    mapping: data.mapping
      ? { name: data.mapping.name, path: data.mapping.path, counts: mappingCounts(data.mapping.data) }
      : null,
    warnings: parsed.stats.unknownLines
      ? ['有 ' + parsed.stats.unknownLines + ' 行没识别成已知块，已保留为 custom']
      : [],
  };
}

function chapterAddCommand(project, args) {
  ensureBaseRevision(project, args);
  const working = JSON.parse(JSON.stringify(project.data));
  const used = usedStoryIds(project);
  if (args.id && used.has(String(args.id))) fail(EXIT.BAD_PROJECT, '章节 ID 已存在：' + args.id);
  const chapterId = args.id ? String(args.id) : uniqueId('ch', used);
  used.add(chapterId);
  const title = args.title || '新章节';
  const sceneId = uniqueId('s', used);
  const sceneTitle = args.scene || 'S01 开头';
  const blocks = [];
  if (!args['no-label']) blocks.push({ id: uniqueId('b', used), type: 'label', data: { name: args.label || 'scene-' + sceneId } });
  const chapter = {
    id: chapterId,
    no: args.no || String((working.story.chapters || []).length + 1).padStart(2, '0'),
    title,
    route: '',
    status: 'wip',
    scenes: [
      { id: sceneId, no: 'S01', title: sceneTitle, where: '', blocks },
    ],
  };
  working.story.chapters = working.story.chapters || [];
  working.story.chapters.push(chapter);
  const saved = writeProject(project, working, args['dry-run']);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    revision: saved.revision,
    changed: [chapterId, sceneId, ...blocks.map((b) => b.id)],
    chapter: { id: chapterId, title },
    scene: { id: sceneId, title: sceneTitle },
  };
}

function sceneAddCommand(project, args) {
  ensureBaseRevision(project, args);
  const chapters = project.data.story.chapters || [];
  let chapter = args.chapter ? chapters.find((c) => String(c.id) === String(args.chapter)) : null;
  if (!chapter && !args.chapter && chapters.length === 1) chapter = chapters[0];
  if (!chapter) {
    fail(EXIT.BAD_PROJECT, 'scene add 需要 --chapter，或项目只有一个章节', {
      chapters: chapters.map((c) => ({ id: c.id, title: c.title })),
    });
  }
  const working = JSON.parse(JSON.stringify(project.data));
  const wc = (working.story.chapters || []).find((c) => String(c.id) === String(chapter.id));
  const used = usedStoryIds(project);
  if (args.id && used.has(String(args.id))) fail(EXIT.BAD_PROJECT, '场景 ID 已存在：' + args.id);
  const sceneId = args.id ? String(args.id) : uniqueId('s', used);
  used.add(sceneId);
  const title = args.title || '新场景';
  const no = args.no || 'S' + String((wc.scenes || []).length + 1).padStart(2, '0');
  const blocks = [];
  if (!args['no-label']) blocks.push({ id: uniqueId('b', used), type: 'label', data: { name: args.label || 'scene-' + sceneId } });
  const scene = { id: sceneId, no, title, where: '', blocks };
  const list = wc.scenes || (wc.scenes = []);
  if (args.after) {
    const at = list.findIndex((s) => String(s.id) === String(args.after));
    if (at < 0) fail(EXIT.BAD_PROJECT, 'after 场景不存在：' + args.after, { scenes: list.map((s) => s.id) });
    list.splice(at + 1, 0, scene);
  } else {
    list.push(scene);
  }
  const saved = writeProject(project, working, args['dry-run']);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    revision: saved.revision,
    changed: [sceneId, ...blocks.map((b) => b.id)],
    chapter: { id: wc.id, title: wc.title },
    scene: { id: sceneId, title, no },
  };
}

function parseSettingValue(text) {
  const raw = String(text == null ? '' : text).trim();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw)) return Number(raw);
  if ((raw[0] === '{' && raw[raw.length - 1] === '}') || (raw[0] === '[' && raw[raw.length - 1] === ']')) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return raw;
    }
  }
  if (raw[0] === '"' && raw[raw.length - 1] === '"') {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return raw;
    }
  }
  return raw;
}

function setSettingPath(obj, key, value) {
  const parts = String(key || '').split('.');
  if (!parts.length || parts.some((p) => !p || p === '__proto__' || p === 'constructor' || p === 'prototype')) {
    fail(EXIT.BAD_PATCH, 'settings 路径不合法：' + key);
  }
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!cur[part] || typeof cur[part] !== 'object' || Array.isArray(cur[part])) cur[part] = {};
    cur = cur[part];
  }
  cur[parts[parts.length - 1]] = value;
}

function hasSettingPath(obj, key) {
  let cur = obj;
  for (const part of String(key || '').split('.')) {
    if (!cur || typeof cur !== 'object' || !(part in cur)) return false;
    cur = cur[part];
  }
  return true;
}

function settingsCommand(project, args) {
  const action = args._[1];
  if (action !== 'get' && action !== 'set') fail(EXIT.USAGE, 'settings 需要 get 或 set');
  const api = getSettingsApi();
  if (action === 'get') {
    return { ok: true, revision: project.rev, settings: api.normalize(project.data.settings || {}) };
  }
  ensureBaseRevision(project, args);
  const assignments = Array.isArray(args.set) ? args.set : args.set ? [args.set] : [];
  if (!assignments.length) fail(EXIT.USAGE, 'settings set 需要至少一个 --set key=value');
  const working = JSON.parse(JSON.stringify(project.data));
  const next = api.normalize(working.settings || {});
  const changed = [];
  assignments.forEach((item) => {
    const eq = String(item).indexOf('=');
    if (eq <= 0) fail(EXIT.BAD_PATCH, '--set 需要 key=value：' + item);
    const key = String(item).slice(0, eq).trim();
    const value = parseSettingValue(String(item).slice(eq + 1));
    setSettingPath(next, key, value);
    changed.push(key);
  });
  working.settings = api.normalize(next);
  const unsupported = changed.filter((key) => !hasSettingPath(working.settings, key));
  if (unsupported.length) {
    fail(EXIT.BAD_PATCH, 'settings 不支持这些键：' + unsupported.join(', '), { supported: Object.keys(working.settings) });
  }
  const saved = writeProject(project, working, args['dry-run']);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    revision: saved.revision,
    changed,
    settings: working.settings,
  };
}

const SCAN_KINDS = {
  sprite: ['graph_bs'],
  bg: ['graph_bg'],
  cg: ['graph_vis', 'graph_vish'],
  ui: ['graph', 'graph_sd'],
  audio: ['bgm', 'se', 'se_env', 'se_sys'],
  voice: ['voice'],
  all: null,
};

function assetsScanCommand(project, args) {
  const root = (project.data.game && project.data.game.root) || '';
  if (!root) fail(EXIT.BAD_PROJECT, '项目没有 game.root，先 project configure --root');
  const kind = String(args.kind || 'all').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(SCAN_KINDS, kind)) {
    fail(EXIT.USAGE, '--kind 需要 sprite|bg|cg|ui|audio|voice|all');
  }
  let scan;
  try {
    scan = scanDirectory(root);
  } catch (err) {
    fail(EXIT.BAD_PROJECT, '扫描游戏目录失败：' + root, { error: String(err.message || err) });
  }
  const wanted = SCAN_KINDS[kind];
  const category = (file) => {
    const base = path.basename(String(file || '')).replace(/\.bin$/i, '');
    if (base === 'graph_bs') return 'sprite';
    if (base === 'graph_bg') return 'bg';
    if (base === 'graph_vis' || base === 'graph_vish') return 'cg';
    if (base === 'graph' || base === 'graph_sd') return 'ui';
    if (base === 'bgm' || base.startsWith('se')) return 'audio';
    if (base === 'voice') return 'voice';
    return 'other';
  };
  const entries = [];
  (scan.archives || []).forEach((archive) => {
    const base = path.basename(String(archive.file || '')).replace(/\.bin$/i, '');
    if (wanted && !wanted.includes(base)) return;
    (archive.entries || []).forEach((entry) => {
      if (kind !== 'all' && category(archive.file) !== kind) return;
      entries.push({
        name: entry.name,
        archive: archive.file,
        kind: category(archive.file),
        size: entry.size,
        w: entry.w || null,
        h: entry.h || null,
        type: entry.type == null ? null : entry.type,
        cells: entry.cells == null ? null : entry.cells,
      });
    });
  });
  const query = String(args.query || '').trim().toLowerCase();
  const filtered = query ? entries.filter((e) => String(e.name).toLowerCase().includes(query)) : entries;
  const cursor = Math.max(0, Number(args.cursor) || 0);
  const limit = Math.max(1, Math.min(1000, Number(args.limit) || 200));
  const slice = filtered.slice(cursor, cursor + limit);
  return {
    ok: true,
    root,
    kind,
    total: filtered.length,
    cursor,
    nextCursor: cursor + slice.length < filtered.length ? String(cursor + slice.length) : null,
    entries: slice,
    archives: (scan.archives || []).length,
  };
}

function mappingRefresh(project, args) {
  ensureBaseRevision(project, args);
  const current = project.data.mapping;
  if (!current || !current.path) fail(EXIT.BAD_PROJECT, '项目没有 mapping.path，先用 project configure --mapping 设置');
  const working = JSON.parse(JSON.stringify(project.data));
  const source = path.isAbsolute(current.path) ? current.path : path.resolve(path.dirname(project.file), current.path);
  working.mapping = readMappingFile(source);
  const saved = writeProject(project, working, args['dry-run']);
  return {
    ok: true,
    dryRun: !!args['dry-run'],
    revision: saved.revision,
    changed: ['mapping'],
    mapping: {
      name: working.mapping.name || '',
      path: working.mapping.path || '',
      counts: mappingCounts(working.mapping.data),
    },
  };
}

function mappingMissingAssets(project, mapping) {
  const scan = scanResourceEntries(project);
  if (scan.warning) return { error: scan.warning, missing: [], scan };
  const missing = [];
  const add = (kind, id, file) => {
    if (file && !scan.entries.has(file)) missing.push({ kind, id, file });
  };
  (mapping.bg || []).forEach((row) => {
    add('bg', row.no, row.file);
    (row.variant || []).forEach((v) => add('bg-variant', row.no + '/' + v.diff, v.file));
  });
  (mapping.cg || []).forEach((row) => add('cg', row.name, row.file || row.name));
  (mapping.sprite || []).forEach((row) => {
    add('sprite', row.bs + '/' + row.pose + '/' + row.cloth, row.body);
    add('sprite-sheet', row.bs + '/' + row.pose + '/' + row.cloth, row.sheet);
  });
  ['bgm', 'se', 'voice'].forEach((kind) => {
    (mapping[kind] || []).forEach((row) => add(kind, row.no, row.file || String(row.no)));
  });
  return { error: '', missing, scan };
}

function mappingCheck(project, args) {
  const info = mappingFileInfo(project);
  const diagnostics = mappingDiagnostics(project);
  const m = project.data.mapping;
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity !== 'error');
  let missing = [];
  if (args.assets && m && info.hasData) {
    const result = mappingMissingAssets(project, m.data);
    if (result.error) {
      errors.push({ severity: 'error', code: 'asset-scan-failed', message: result.error });
    } else {
      missing = result.missing;
      if (missing.length) {
        errors.push({
          severity: 'error',
          code: 'asset-missing',
          message: '映射表引用了 ' + missing.length + ' 个扫描结果里没有的资源',
        });
      }
    }
  }
  return {
    ok: !!m && info.hasData && errors.length === 0,
    revision: project.rev,
    game: {
      root: (project.data.game && project.data.game.root) || '',
      exists: !!(project.data.game && project.data.game.root && fs.existsSync(project.data.game.root)),
    },
    mapping: {
      name: info.name,
      path: info.path,
      hasData: info.hasData,
      fileExists: info.fileExists,
      stale: info.stale,
      counts: info.counts,
    },
    errors,
    warnings,
    missing: missing.slice(0, 200),
    missingCount: missing.length,
    checkedAssets: !!args.assets,
  };
}

function applyPatch(project, patch, dryRun) {
  if (!patch || !Array.isArray(patch.ops)) fail(EXIT.BAD_PATCH, 'patch.ops 必须是数组');
  if (patch.baseRevision && patch.baseRevision !== project.rev) {
    fail(EXIT.STALE, 'baseRevision 和当前项目不一致，请重新读取', {
      expected: patch.baseRevision,
      actual: project.rev,
    });
  }

  const working = JSON.parse(JSON.stringify(project.data));
  const work = { data: working };
  refreshIdSeq(work);
  const diffs = [];
  const changed = [];
  const invalid = [];

  for (const op of patch.ops) {
    if (!op || typeof op !== 'object' || !op.op) fail(EXIT.BAD_PATCH, 'op 缺少 op 字段');
    if (op.op === 'insert') {
      const anchor = op.afterId || op.beforeId;
      const hit = findBlock(work, anchor);
      if (!hit) fail(EXIT.BAD_PATCH, `insert 的锚点不存在：${anchor}`);
      const src = op.block || {};
      const block = {
        id: src.id || nextBlockId(),
        type: src.type,
        data: JSON.parse(JSON.stringify(src.data || {})),
      };
      if (!TYPES[block.type]) fail(EXIT.BAD_PATCH, `未知块类型：${block.type}`);
      if (src.extra) block.extra = src.extra.slice();
      const diag = validateBlock(block);
      if (diag.some((d) => d.severity === 'error')) {
        invalid.push(...diag);
        continue;
      }
      const at = hit.list.indexOf(hit.block);
      hit.list.splice(op.beforeId ? at : at + 1, 0, block);
      changed.push(block.id);
      diffs.push({ op: 'insert', blockId: block.id, dsl: (codeOf(block) || []).join('\n') });
      continue;
    }

    if (op.op === 'delete') {
      const hit = findBlock(work, op.blockId);
      if (!hit) fail(EXIT.BAD_PATCH, `delete 的块不存在：${op.blockId}`);
      const before = (codeOf(hit.block) || []).join('\n');
      hit.list.splice(hit.list.indexOf(hit.block), 1);
      changed.push(op.blockId);
      diffs.push({ op: 'delete', blockId: op.blockId, before });
      continue;
    }

    const hit = findBlock(work, op.blockId);
    if (!hit) fail(EXIT.BAD_PATCH, `块不存在：${op.blockId}`);
    const block = hit.block;

    if (op.op === 'update') {
      if (!op.data || typeof op.data !== 'object') fail(EXIT.BAD_PATCH, 'update 缺少 data');
      const before = (codeOf(block) || []).join('\n');
      block.data = JSON.parse(JSON.stringify(op.data));
      const diag = validateBlock(block);
      if (diag.some((d) => d.severity === 'error')) {
        invalid.push(...diag);
        block.data = (project.data && findBlock(project, block.id)?.block.data) || block.data;
        continue;
      }
      changed.push(block.id);
      diffs.push({ op: 'update', blockId: block.id, before, after: (codeOf(block) || []).join('\n') });
      continue;
    }

    if (op.op === 'replaceDsl') {
      const parsed = parseDslLines(op.dsl);
      if (parsed.length !== 1 || parsed[0].type === 'note' || parsed[0].type === 'custom') {
        fail(EXIT.BAD_PATCH, 'replaceDsl 必须是一条可识别的单行 DSL');
      }
      const before = (codeOf(block) || []).join('\n');
      block.type = parsed[0].type;
      block.data = parsed[0].data || {};
      if (parsed[0].extra && parsed[0].extra.length) block.extra = parsed[0].extra.slice();
      else delete block.extra;
      const diag = validateBlock(block);
      if (diag.some((d) => d.severity === 'error')) {
        invalid.push(...diag);
        continue;
      }
      changed.push(block.id);
      diffs.push({ op: 'replaceDsl', blockId: block.id, before, after: (codeOf(block) || []).join('\n') });
      continue;
    }

    if (op.op === 'move') {
      const target = findBlock(work, op.afterId || op.beforeId);
      if (!target) fail(EXIT.BAD_PATCH, `move 的目标不存在：${op.afterId || op.beforeId}`);
      const from = hit.list.indexOf(block);
      hit.list.splice(from, 1);
      const at = target.list.indexOf(target.block) + (op.afterId ? 1 : 0);
      target.list.splice(at, 0, block);
      changed.push(block.id);
      diffs.push({ op: 'move', blockId: block.id });
      continue;
    }

    if (op.op === 'comment' || op.op === 'uncomment') {
      if (op.op === 'comment' && block.type === 'note') continue;
      if (op.op === 'uncomment' && block.type !== 'note') continue;
      if (op.op === 'comment') {
        const lines = codeOf(block);
        if (!lines) fail(EXIT.BAD_PATCH, `块 ${block.id} 没有 DSL，不能注释`);
        const note = {
          id: block.id,
          type: 'note',
          data: { text: lines.join('\n') },
          commentSource: JSON.parse(JSON.stringify(block)),
        };
        const at = hit.list.indexOf(block);
        hit.list.splice(at, 1, note);
        changed.push(note.id);
        diffs.push({ op: 'comment', blockId: block.id, before: lines.join('\n'), after: '# ' + lines.join('\n# ') });
      } else {
        const source = block.commentSource;
        const sourceText = source ? (codeOf(source) || []).join('\n').trim() : '';
        const noteText = String(block.data && block.data.text || '').trim();
        let restored = null;
        if (source && sourceText && sourceText === noteText) {
          restored = [JSON.parse(JSON.stringify(source))];
          restored[0].id = block.id;
        } else {
          restored = parseDslLines(noteText);
          if (!restored.length || restored.some((b) => b.type === 'note' || b.type === 'custom')) {
            fail(EXIT.BAD_PATCH, `注释 ${block.id} 里的内容不是可识别指令`);
          }
          restored = restored.map((src) => ({
            id: nextBlockId(),
            type: src.type,
            data: JSON.parse(JSON.stringify(src.data || {})),
            ...(src.extra && src.extra.length ? { extra: src.extra.slice() } : {}),
          }));
        }
        const at = hit.list.indexOf(block);
        hit.list.splice(at, 1, ...restored);
        changed.push(...restored.map((b) => b.id));
        diffs.push({ op: 'uncomment', blockId: block.id, after: restored.map((b) => (codeOf(b) || []).join('\n')).join('\n') });
      }
      continue;
    }

    fail(EXIT.BAD_PATCH, `不支持的 op：${op.op}`);
  }

  if (invalid.length) {
    return { ok: false, code: 'invalid-blocks', diagnostics: invalid, changed: [], diffs: [] };
  }

  const text = JSON.stringify(working, null, 2) + '\n';
  const nextRev = revision(text);
  if (!dryRun) {
    const tmp = project.file + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, project.file);
  }
  return {
    ok: true,
    dryRun: !!dryRun,
    revision: nextRev,
    changed,
    diffs,
    diagnostics: [],
  };
}

function scanResourceEntries(project) {
  const root = project.data.game && project.data.game.root;
  const entries = new Map();
  if (!root) return { root: '', entries, warning: '项目没有 game.root' };
  try {
    const scan = scanDirectory(root);
    (scan.archives || []).forEach((archive) => {
      (archive.entries || []).forEach((entry) => {
        if (entry.name) entries.set(entry.name, entry);
      });
    });
    return { root, entries, warning: '' };
  } catch (err) {
    return { root, entries, warning: String(err.message || err) };
  }
}

function assetsCommand(project, args) {
  const kind = String(args.kind || '').toLowerCase();
  if (!['bg', 'cg', 'sprite'].includes(kind)) fail(EXIT.USAGE, 'assets list 需要 --kind bg|cg|sprite');
  const mapping = project.data.mapping && project.data.mapping.data;
  if (!mapping) fail(EXIT.BAD_PROJECT, '项目没有 mapping，无法列出资源');
  const scan = scanResourceEntries(project);
  if (scan.warning && scan.root) fail(EXIT.BAD_PROJECT, '扫描资源失败：' + scan.warning);
  const entries = scan.entries;
  const rows = mapping[kind] || [];
  const items = rows.slice(0, Math.max(1, Math.min(500, Number(args.limit) || 100))).map((row) => {
    if (kind === 'bg') {
      const entry = entries.get(row.file);
      return {
        id: String(row.no),
        name: row.name,
        file: row.file,
        available: !!entry,
        width: entry && entry.w,
        height: entry && entry.h,
        path: entry && entry.path,
        offset: entry && { x: entry.offsetX, y: entry.offsetY },
        pivot: entry && { x: entry.pivotX, y: entry.pivotY },
      };
    }
    if (kind === 'cg') {
      const entry = entries.get(row.name);
      return {
        id: String(row.name),
        name: row.name,
        file: row.name,
        available: !!entry,
        width: entry && entry.w,
        height: entry && entry.h,
        path: entry && entry.path,
      };
    }
    const body = entries.get(row.body);
    const sheet = entries.get(row.sheet);
    return {
      id: `${row.bs}/${row.pose}/${row.cloth}`,
      bs: row.bs,
      cha: row.cha,
      pose: row.pose,
      cloth: row.cloth,
      poseName: row.pose_name,
      clothName: row.cloth_name,
      body: row.body,
      sheet: row.sheet,
      faces: row.faces,
      available: !!body,
      width: body && body.w,
      height: body && body.h,
      path: body && body.path,
      sheetAvailable: !!sheet,
    };
  });
  const info = mappingFileInfo(project);
  return {
    ok: true,
    revision: project.rev,
    kind,
    root: scan.root,
    mapping: {
      name: info.name,
      path: info.path,
      stale: info.stale,
      counts: info.counts,
    },
    total: rows.length,
    items,
  };
}

function assetInspect(project, spec) {
  const parts = String(spec || '').split(':');
  const kind = String(parts.shift() || '').toLowerCase();
  if (!['bg', 'cg', 'sprite'].includes(kind) || !parts.length) {
    fail(EXIT.USAGE, 'assets inspect 需要 bg:<id>、cg:<name> 或 sprite:<cha>:<pose>:<cloth>');
  }
  const mapping = project.data.mapping && project.data.mapping.data;
  if (!mapping) fail(EXIT.BAD_PROJECT, '项目没有 mapping');
  let row = null;
  if (kind === 'bg') row = (mapping.bg || []).find((r) => String(r.no) === String(parts[0]));
  if (kind === 'cg') row = (mapping.cg || []).find((r) => String(r.name) === String(parts[0]));
  if (kind === 'sprite') {
    row = (mapping.sprite || []).find(
      (r) => String(r.bs) === String(parts[0]) && String(r.pose) === String(parts[1]) && String(r.cloth) === String(parts[2])
    );
  }
  if (!row) fail(EXIT.BAD_PROJECT, `mapping 里找不到资源 ${spec}`);
  const root = project.data.game && project.data.game.root;
  let entry = null;
  let sheet = null;
  if (root) {
    try {
      const scan = scanDirectory(root);
      const entries = new Map();
      (scan.archives || []).forEach((archive) => (archive.entries || []).forEach((e) => entries.set(e.name, e)));
      entry = entries.get(kind === 'bg' ? row.file : kind === 'cg' ? row.name : row.body) || null;
      if (kind === 'sprite') sheet = entries.get(row.sheet) || null;
    } catch (_) {}
  }
  return {
    ok: true,
    revision: project.rev,
    kind,
    row,
    body: entry,
    sheet,
    available: !!entry,
  };
}

function docsCommand() {
  const candidates = [
    process.env.HCB_AGENT_DOCS,
    path.join(ROOT, 'skills', 'hcb-ir-editor'),
    path.join(process.resourcesPath || '', 'agent', 'skill'),
    path.join(process.resourcesPath || '', 'agent', 'skills', 'hcb-ir-editor'),
  ].filter(Boolean);
  const base = candidates.find((dir) => fs.existsSync(path.join(dir, 'SKILL.md')));
  if (!base) fail(EXIT.USAGE, '找不到 Agent skill 文档', { candidates });
  const refs = ['from-zero', 'blocks', 'mapping', 'story-editing', 'cli', 'dsl', 'patch', 'project-model', 'recipes'];
  const references = {};
  refs.forEach((name) => {
    const file = path.join(base, 'references', name + '.md');
    if (fs.existsSync(file)) references[name] = file;
  });
  return {
    ok: true,
    version: require(path.join(ROOT, 'package.json')).version,
    skill: path.join(base, 'SKILL.md'),
    references,
  };
}

function renderCommand(project, args) {
  if (!args.block && !args.scene && !args.asset) fail(EXIT.USAGE, 'render 需要 --block、--scene 或 --asset');
  if (!args.out) fail(EXIT.USAGE, 'render 需要 --out');
  const resultFile = path.join(require('node:os').tmpdir(), 'hcb-render-' + process.pid + '-' + Date.now() + '.json');
  const electronPath = process.env.HCB_APP_EXE ? null : require('electron');
  const script = path.join(ROOT, 'tools', 'hcb-render.cjs');
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  let renderProject = project.file;
  let tempProject = null;
  let blockArg = args.block;
  const appExe = process.env.HCB_APP_EXE;
  if (args.asset) {
    const parts = String(args.asset).split(':');
    const kind = parts.shift();
    let block;
    if (kind === 'bg') block = { id: '_asset', type: 'bg', data: { id: parts[0] } };
    else if (kind === 'cg') block = { id: '_asset', type: 'cg', data: { name: parts.join(':') } };
    else if (kind === 'sprite') {
      block = {
        id: '_asset',
        type: 'bs',
        data: {
          cha: parts[0], pose: parts[1] || '1', cloth: parts[2] || '0', face: parts[3] || '0',
          l: parts[4] || '1', pos: 'm', z: '1600', x: '0', y: '0', lyr: '1',
        },
      };
    } else fail(EXIT.USAGE, '不支持的 asset 类型：' + kind);
    blockArg = '_asset';
    if (!appExe) {
      const clone = JSON.parse(JSON.stringify(project.data));
      clone.story = {
        chapters: [{ id: '_asset', title: 'asset', scenes: [{ id: '_asset', title: 'asset', blocks: [block] }] }],
      };
      tempProject = path.join(require('node:os').tmpdir(), 'hcb-asset-' + process.pid + '-' + Date.now() + '.hcbproj');
      fs.writeFileSync(tempProject, JSON.stringify(clone, null, 2) + '\n');
      renderProject = tempProject;
    }
  }
  const target = args.scene ? ['--scene', args.scene] : ['--block', blockArg];
  const command = appExe || electronPath;
  let commandArgs;
  let requestFile = null;
  if (appExe) {
    requestFile = path.join(require('node:os').tmpdir(), 'hcb-render-req-' + process.pid + '-' + Date.now() + '.json');
    fs.writeFileSync(requestFile, JSON.stringify({
      projectFile: renderProject,
      resultFile,
      outFile: path.resolve(args.out),
      width: String(args.width || 1280),
      blockId: args.scene ? '' : blockArg,
      sceneId: args.scene ? args.scene : '',
      asset: args.asset || '',
    }));
    env.HCB_AGENT_RENDER = requestFile;
    commandArgs = ['--user-data-dir=' + path.join(require('node:os').tmpdir(), 'hcb-agent-render-profile-' + process.pid)];
  } else {
    commandArgs = [script, renderProject, '--result', resultFile, '--out', path.resolve(args.out), '--width', String(args.width || 1280), ...target];
  }
  const child = spawnSync(
    command,
    commandArgs,
    { stdio: 'inherit', windowsHide: true, env }
  );
  let result = null;
  try {
    result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  } catch (_) {}
  try {
    fs.unlinkSync(resultFile);
  } catch (_) {}
  if (requestFile) {
    try {
      fs.unlinkSync(requestFile);
    } catch (_) {}
  }
  if (tempProject) {
    try {
      fs.unlinkSync(tempProject);
    } catch (_) {}
  }
  if (child.status !== 0 || !result || !result.ok) {
    fail(EXIT.RENDER, '预览渲染失败', result || { status: child.status });
  }
  if (args.asset) result.asset = args.asset;
  return result;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args._.length) {
    process.stdout.write(usage());
    process.exit(args.help ? EXIT.OK : EXIT.USAGE);
  }
  const cmd = args._[0];
  let result;
  if (cmd === 'docs') {
    result = docsCommand();
  } else if (cmd === 'import') {
    result = importCommand(args);
  } else if (cmd === 'init') {
    result = projectInitCommand(args, args._[1]);
  } else if (cmd === 'project' && args._[1] === 'init') {
    result = projectInitCommand(args);
  } else if (cmd === 'chapter' && args._[1] === 'add') {
    if (!args._[2]) fail(EXIT.USAGE, 'chapter add 缺少 project.hcbproj');
    result = chapterAddCommand(loadProject(path.resolve(args._[2])), args);
  } else if (cmd === 'scene' && args._[1] === 'add') {
    if (!args._[2]) fail(EXIT.USAGE, 'scene add 缺少 project.hcbproj');
    result = sceneAddCommand(loadProject(path.resolve(args._[2])), args);
  } else if (cmd === 'settings') {
    if (!args._[2]) fail(EXIT.USAGE, 'settings 缺少 project.hcbproj');
    result = settingsCommand(loadProject(path.resolve(args._[2])), args);
  } else if (cmd === 'assets' && args._[1] === 'scan') {
    if (!args._[2]) fail(EXIT.USAGE, 'assets scan 缺少 project.hcbproj');
    result = assetsScanCommand(loadProject(path.resolve(args._[2])), args);
  } else {
    const projectFile = args._[1];
    if (!projectFile) fail(EXIT.USAGE, '缺少 project.hcbproj');
    const project = loadProject(path.resolve(projectFile));
    if (cmd === 'outline') result = outline(project);
    else if (cmd === 'scene') result = scenePayload(project, args.id, args);
    else if (cmd === 'find') result = findCommand(project, args);
    else if (cmd === 'validate') result = validate(project);
    else if (cmd === 'project') {
      if (args._[2] !== 'configure') fail(EXIT.USAGE, 'project 需要 configure 或 init');
      result = projectConfigure(project, args);
    } else if (cmd === 'mapping') {
      const action = args._[2];
      if (action === 'refresh') result = mappingRefresh(project, args);
      else if (action === 'check') result = mappingCheck(project, args);
      else fail(EXIT.USAGE, 'mapping 需要 refresh 或 check');
    } else if (cmd === 'assets') {
      const action = args._[2];
      if (action === 'list') result = assetsCommand(project, args);
      else if (action === 'inspect') result = assetInspect(project, args._[3]);
      else fail(EXIT.USAGE, 'assets 需要 list、inspect 或 scan');
    } else if (cmd === 'render') result = renderCommand(project, args);
    else if (cmd === 'apply') {
      let patch;
      try {
        patch = args.patch === '-' ? JSON.parse(fs.readFileSync(0, 'utf8')) : JSON.parse(fs.readFileSync(args.patch, 'utf8'));
      } catch (err) {
        fail(EXIT.BAD_PATCH, '读不到或解析不了 patch', { error: String(err.message || err) });
      }
      result = applyPatch(project, patch, args['dry-run']);
    } else fail(EXIT.USAGE, `未知命令：${cmd}`);
  }
  process.stdout.write(JSON.stringify(result, null, args.json ? 0 : 2) + '\n');
  process.exit(result.ok === false ? EXIT.BAD_PATCH : EXIT.OK);
}

main();
