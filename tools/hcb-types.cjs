/* eslint-disable no-new-func */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/*
 * 把浏览器版 core/types 装进一个最小 VM 上下文，复用编辑器自己的原语定义。
 * 不在 CLI 里复制 40 个 TYPES，避免 DSL 序列化和应用本体漂移。
 */
function loadEditorTypes() {
  const root = path.join(__dirname, '..');
  const core = fs.readFileSync(path.join(root, 'src', 'app', 'core.js'), 'utf8');
  const types = fs.readFileSync(path.join(root, 'src', 'app', 'types.js'), 'utf8');
  const context = {
    console,
    document: {
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
    },
    CHAPTERS: [],
    state: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    nid: () => 'b-0',
    flatten: (list) => (list || []).flatMap((b) => [b].concat(context.flatten(b.children))),
    listOfBlock: () => null,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(core + '\n' + types + '\n;globalThis.__TYPES = TYPES;', context, {
    filename: 'editor-types-vm.js',
  });
  return context.__TYPES;
}

function blockCode(TYPES, block) {
  const def = TYPES[block.type];
  if (!def || typeof def.code !== 'function') return null;
  const lines = def.code(block.data || {}, block);
  if (!lines) return null;
  const out = Array.isArray(lines) ? lines.slice() : [String(lines)];
  if (!block.extra || !block.extra.length) return out;
  out[0] = out[0].replace(/\]\s*$/, ',' + block.extra.join(',') + ']');
  return out;
}

function blockSummary(TYPES, block) {
  const def = TYPES[block.type];
  if (!def) return '';
  try {
    return def.text ? String(def.text(block.data || {}, block) || '') : '';
  } catch (_) {
    return '';
  }
}

function blockWarn(TYPES, block) {
  const def = TYPES[block.type];
  if (!def || typeof def.warn !== 'function') return false;
  try {
    return !!def.warn(block.data || {}, block);
  } catch (_) {
    return false;
  }
}

module.exports = { loadEditorTypes, blockCode, blockSummary, blockWarn };
