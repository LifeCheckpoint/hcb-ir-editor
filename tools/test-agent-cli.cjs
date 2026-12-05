#!/usr/bin/env node
'use strict';

/* hcb CLI 冒烟：不依赖游戏资源，验证结构读取、patch、注释和 PNG 渲染。 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'hcb.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hcb-agent-test-'));
const project = path.join(tmp, 'agent.hcbproj');
const png = path.join(tmp, 'preview.png');
const patch = path.join(tmp, 'patch.json');
const mapping = path.join(tmp, 'test-mapping.toml');
const initProject = path.join(tmp, 'init.hcbproj');
const importedProject = path.join(tmp, 'imported.hcbproj');
const importScript = path.join(tmp, 'import.txt');
const gameDir = path.join(tmp, 'game');
const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;

function writeBgArchive(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const name = Buffer.from('BG500\0');
  const header = Buffer.alloc(8 + 12 + name.length);
  header.writeUInt32LE(1, 0);
  header.writeUInt32LE(name.length, 4);
  header.writeUInt32LE(0, 8);
  header.writeUInt32LE(8 + 12 + name.length, 12);
  header.writeUInt32LE(48, 16);
  name.copy(header, 20);
  const body = Buffer.alloc(48);
  body.write('hzc1', 0, 'latin1');
  body.writeUInt32LE(4, 4);
  body[18] = 1;
  body.writeUInt16LE(1, 20);
  body.writeUInt16LE(1, 22);
  fs.writeFileSync(path.join(dir, 'graph_bg.bin'), Buffer.concat([header, body]));
}

function run(args, options) {
  const out = execFileSync(process.execPath, [CLI].concat(args), {
    cwd: ROOT,
    encoding: 'utf8',
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    ...options,
  });
  return JSON.parse(out);
}

function check(label, ok, extra) {
  if (!ok) {
    console.error('FAIL', label, extra || '');
    process.exitCode = 1;
  } else {
    console.log('ok  ', label);
  }
}

const data = {
  format: 'hcb-ir/project',
  version: 2,
  game: { root: '' },
  settings: null,
  story: {
    chapters: [
      {
        id: 'ch1',
        title: 'Agent',
        scenes: [
          {
            id: 's1',
            title: 'S1',
            blocks: [
              { id: 'b-1', type: 'start', data: {} },
              { id: 'b-2', type: 'bg', data: { id: '500' } },
              { id: 'b-3', type: 'dia', data: { text: '旧台词' } },
            ],
          },
        ],
      },
    ],
  },
  bindings: [],
  mapping: null,
  ui: {},
};
fs.writeFileSync(project, JSON.stringify(data, null, 2) + '\n');
fs.writeFileSync(
  mapping,
  [
    'character = [{ no = 1, name = "测试角色" }]',
    'sprite = [{ cha = 1, pose = 1, cloth = 0, body = "CHR_TEST", sheet = "CHR_TEST_F", faces = 4 }]',
    'bg = [{ no = 500, name = "背景", file = "BG500" }]',
    'cg = [{ name = "CG01" }]',
    'bgm = [{ no = 1, name = "BGM", file = "1" }]',
    'se = [{ no = 1, name = "SE", file = "1" }]',
    'voice = [{ no = 1, name = "语音", file = "1" }]',
    '',
  ].join('\n')
);

try {
  const configured = run(['project', project, 'configure', '--mapping', mapping, '--json']);
  check(
    'project configure mapping',
    configured.ok && configured.mapping.counts.bg === 1 && configured.mapping.counts.voice === 1,
    configured
  );
  check(
    'project configure wrote snapshot',
    JSON.parse(fs.readFileSync(project, 'utf8')).mapping.data.bg[0].file === 'BG500'
  );

  const mappingCheck = run(['mapping', project, 'check', '--json']);
  check('mapping check', mappingCheck.ok && mappingCheck.mapping.stale === false, mappingCheck);

  const outline = run(['outline', project, '--json']);
  check('outline', outline.ok && outline.counts.blocks === 3, outline);
  check('outline mapping summary', outline.mapping.name === 'test-mapping' && outline.mapping.counts.bg === 1, outline.mapping);

  fs.appendFileSync(mapping, '\n# changed\n');
  const stale = run(['outline', project, '--json']);
  check('outline detects stale mapping', stale.mapping.stale === true, stale.mapping);
  const refreshed = run(['mapping', project, 'refresh', '--json']);
  check('mapping refresh', refreshed.ok && refreshed.mapping.path === mapping, refreshed);
  const afterRefresh = run(['mapping', project, 'check', '--json']);
  check('mapping refresh clears stale', afterRefresh.mapping.stale === false, afterRefresh);

  const scene = run(['scene', project, '--id', 's1', '--json']);
  check('scene', scene.ok && scene.blocks.length === 3, scene);

  fs.writeFileSync(
    patch,
    JSON.stringify({
      baseRevision: afterRefresh.revision,
      ops: [
        { op: 'update', blockId: 'b-3', data: { text: '新台词' } },
        { op: 'insert', afterId: 'b-3', block: { type: 'wait', data: { time: '500' } } },
      ],
    })
  );

  const dry = run(['apply', project, '--patch', patch, '--dry-run', '--json']);
  check('apply dry-run', dry.ok && dry.dryRun && dry.changed.length === 2, dry);
  check('dry-run does not write', fs.readFileSync(project, 'utf8').includes('旧台词'));

  const applied = run(['apply', project, '--patch', patch, '--json']);
  check('apply', applied.ok && applied.changed.length === 2, applied);
  check('apply wrote', fs.readFileSync(project, 'utf8').includes('新台词'));

  const valid = run(['validate', project, '--json']);
  check('validate', valid.ok && valid.counts.errors === 0, valid);

  writeBgArchive(gameDir);
  const init = run(['project', 'init', initProject, '--root', gameDir, '--title', '初始化章', '--json']);
  check('project init', init.ok && init.block.type === 'label' && fs.existsSync(initProject), init);
  const initOutline = run(['outline', initProject, '--json']);
  check('project init outline', initOutline.ok && initOutline.counts.scenes === 1 && initOutline.counts.blocks === 1, initOutline);

  const set = run(['settings', 'set', initProject, '--set', 'stage.width=1600', '--set', 'preview.easing=ease-in', '--json']);
  check('settings set', set.ok && set.settings.stage.width === 1600 && set.settings.preview.easing === 'ease-in', set);
  const got = run(['settings', 'get', initProject, '--json']);
  check('settings get', got.ok && got.settings.stage.width === 1600, got);

  fs.writeFileSync(importScript, '::start\n[msg,normal]\n[dia,一]\n::second\n[dia,二]\n');
  const imported = run(['import', importScript, '--out', importedProject, '--root', gameDir, '--title', '导入章', '--json']);
  check('import', imported.ok && imported.scenes.length === 2 && imported.blockCount === 5, imported);
  const importedOutline = run(['outline', importedProject, '--json']);
  check('import outline', importedOutline.ok && importedOutline.counts.scenes === 2, importedOutline);

  const chapterAdded = run(['chapter', 'add', importedProject, '--title', '第二章', '--json']);
  check('chapter add', chapterAdded.ok && chapterAdded.chapter.id && chapterAdded.scene.id, chapterAdded);
  const sceneAdded = run(['scene', 'add', importedProject, '--chapter', chapterAdded.chapter.id, '--title', 'S02 新场景', '--json']);
  check('scene add', sceneAdded.ok && sceneAdded.scene.id, sceneAdded);
  const afterStructure = run(['outline', importedProject, '--json']);
  check('structure counts', afterStructure.ok && afterStructure.counts.chapters === 2 && afterStructure.counts.scenes === 4, afterStructure);

  const scan = run(['assets', 'scan', initProject, '--kind', 'bg', '--json']);
  check('assets scan', scan.ok && scan.entries.some((e) => e.name === 'BG500'), scan);

  const comment = run(['apply', project, '--json', '--patch', '-'], {
    input: JSON.stringify({ ops: [{ op: 'comment', blockId: 'b-3' }] }),
  });
  check('comment', comment.ok && comment.changed[0] === 'b-3', comment);
  const uncomment = run(['apply', project, '--json', '--patch', '-'], {
    input: JSON.stringify({ ops: [{ op: 'uncomment', blockId: 'b-3' }] }),
  });
  check('uncomment', uncomment.ok && uncomment.changed.includes('b-3'), uncomment);

  const rendered = run(['render', project, '--block', 'b-3', '--out', png, '--width', '320', '--json']);
  check('render', rendered.ok && fs.existsSync(png) && fs.statSync(png).size > 1000, rendered);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (process.exitCode) process.exit(process.exitCode);
console.log('all agent CLI checks passed');
