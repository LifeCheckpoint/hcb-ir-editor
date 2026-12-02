/* ==========================================================================
   hcb-ir-editor · 块视图 / 舞台 / 接线
   从 renderer.js 拆出；classic script，与同目录其它文件共享全局词法作用域。
   ========================================================================== */

'use strict';

  /* ------------------------------------------------------------------ *
   * 工具
   * ------------------------------------------------------------------ */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* 块在界面上的读法：一句话 + DSL 原文 */
  function blockCode(block) {
    const def = TYPES[block.type];
    if (!def || !def.code) return null;
    const lines = def.code(block.data || {}, block);
    if (!lines) return null;
    if (!block.extra || !block.extra.length) return lines;
    // 导入时认不出的尾部参数，原样留在行尾
    const out = lines.slice();
    out[0] = out[0].replace(/\]\s*$/, ',' + block.extra.join(',') + ']');
    return out;
  }

  function viewOf(block) {
    const def = TYPES[block.type] || { label: block.type, group: 'flow', icon: 'sticky-note', text: () => '', fields: [] };
    const d = block.data || {};
    const speaker = def.speaker ? def.speaker(d, block) : '';
    return {
      def,
      label: block.type === 'dia' ? (speaker ? '对话' : '旁白') : def.label,
      text: def.text ? def.text(d, block) : '',
      meta: def.meta ? def.meta(d, block) : '',
      speaker,
      empty: def.empty ? def.empty(d, block) : false,
      warn: def.warn ? def.warn(d, block) : false,
      mono: !!def.mono,
      code: blockCode(block),
    };
  }

  /* 只有紧挨着 dia 的上一块是 cha 时，这一句才算对话；再往后是旁白 */
  function speakerBefore(block) {
    const hit = listOfBlock(block.id);
    if (!hit) return '';
    const i = hit.list.indexOf(block) - 1;
    const prev = i >= 0 ? hit.list[i] : null;
    if (prev && prev.type === 'cha') return prev.data.show || prev.data.name || '';
    return '';
  }

  /* 全文里的标签，给跳转的下拉提示用 */
  function allLabels() {
    const out = [];
    CHAPTERS.forEach((ch) =>
      ch.scenes.forEach((sc) =>
        flatten(sc.blocks).forEach((b) => {
          if (b.type === 'label' && b.data && b.data.name) out.push(bareName(b.data.name));
        })
      )
    );
    return out;
  }

  /* 立绘表由资源库统一构建，选择器直接用 */
  const spriteSource = () => (window.RES ? window.RES.spriteChars() : []);

  const spriteCharByCha = (cha) => (hasMapping() ? spriteSource().find((c) => Number(c.cha) === Number(cha)) : null);

  /* 立绘编号对应 mapping 的 bs（旧表没有 bs 时等于 cha） */
  const spriteCha = (id) => {
    const ch = spriteCharByCha(id);
    if (ch) return { name: ch.name };
    if (!hasMapping()) return null;
    const mapped = window.MAPPING.character(Number(id));
    return mapped ? { name: mapped.name } : null;
  };

  const mapCg = (name) => (window.MAPPING ? window.MAPPING.cg(name) : null);
  const mapAudio = (kind, no) => (window.MAPPING ? window.MAPPING.audio(kind, no) : null);
  const mapVoice = (no) => (window.MAPPING ? window.MAPPING.voice(no) : null);

  function spritePick(block) {
    if (!hasMapping()) return null;
    const d = block.data || {};
    const ch = spriteCharByCha(d.cha);
    if (!ch) return null;
    // 映射表里的 pose / cloth 数字可能不是数组下标，按编号找
    let pi = ch.poseNos.indexOf(Number(d.pose));
    if (pi < 0) pi = 0;
    let ci = ch.clothNos.indexOf(Number(d.cloth));
    if (ci < 0) ci = 0;
    const poseNo = ch.poseNos[pi] == null ? 1 : ch.poseNos[pi];
    const clothNo = ch.clothNos[ci] == null ? 0 : ch.clothNos[ci];
    const pose = ch.poses[pi];
    const cloth = ch.cloths[ci];
    const key = poseNo + '|' + clothNo;
    const lv = d.l == null || d.l === '' ? '1' : String(d.l);
    // 缺变体时回退到默认底图；实机缺 U 会直接报错，但预览不应整块消失。
    const vbody = ch.bodyVariants && ch.bodyVariants[key] ? ch.bodyVariants[key][lv] : null;
    const vsheet = ch.sheetVariants && ch.sheetVariants[key] ? ch.sheetVariants[key][lv] : null;
    const body = vbody || ch.bodies[key] || null;
    const sheet = vsheet || ch.sheets[key] || null;
    return { ch, pose, cloth, poseNo, clothNo, key, lv, body, sheet, pi, ci };
  }

  /* 站在这一块时，画面里有什么：从本章开头按顺序把原语跑一遍
     背景、立绘、BGM 都跨场景留着，和脚本里一样 */
  const stageStateCache = new Map();

  function invalidateStageCache() {
    stageStateCache.clear();
  }

  function copyStageState(st) {
    const sprites = {};
    Object.keys(st.sprites || {}).forEach((key) => {
      sprites[key] = Object.assign({}, st.sprites[key]);
    });
    return Object.assign({}, st, {
      sprites,
      spriteOrder: (st.spriteOrder || []).slice(),
      layerOrder: (st.layerOrder || []).slice(),
      camera: Object.assign({}, st.camera),
      motion: Object.assign({}, st.motion),
      shake: st.shake ? Object.assign({}, st.shake) : null,
    });
  }

  function stageState(scene, block, opts) {
    if (stageStateCache.has(block.id)) return stageStateCache.get(block.id);
    const bulk = !opts || opts.bulk !== false;
    const st = {
      bg: null, cg: null, cgData: null, msg: 'normal', sprites: {}, spriteOrder: [], layerOrder: [],
      bgm: null, se: null, text: '', speaker: '', screen: null, screenAlpha: 1,
      camera: { x: 0, y: 0, z: 0 }, motion: { x: 0, y: 0, z: 0 }, shake: null,
      snow: null, fog: false, effect: null,
    };
    let speakerRun = '';
    const run = (b) => {
      const d = b.data || {};
      if (b.type === 'bg') {
        st.bg = d.id;
        st.bgDiff = d.diff;
        st.screen = null;
        if (!st.layerOrder.includes('bg')) st.layerOrder.push('bg');
      } else if (b.type === 'cg') {
        if (d.keep && st.cg) {
          st.cgData = Object.assign({}, st.cgData, { time: d.time });
        } else {
          st.cg = d.name;
          st.cgData = Object.assign({}, d);
        }
        st.screen = null;
        if (!st.layerOrder.includes('cg')) st.layerOrder.push('cg');
      } else if (b.type === 'bs') {
        if (d.l === '-10') {
          speakerRun = '';
          return;
        }
        // 4 参 bs 只改姿势/表情；实机在没有立绘时不会凭空创建。
        const layoutKeys = ['l', 'pos', 'z', 'x', 'y', 'lyr'];
        const hasLayout = layoutKeys.some((k) => d[k] !== '' && d[k] != null);
        const prev = st.sprites[d.cha] || null;
        if (!hasLayout && !prev) {
          st.screen = null;
          return;
        }
        const pickBlock = prev && !hasLayout
          ? { data: Object.assign({}, d, { l: prev.l, pos: prev.pos, z: prev.z, x: prev.x, y: prev.y, lyr: prev.lyr }) }
          : b;
        const pick = spritePick(pickBlock);
        const layout = hasLayout
          ? {
              pos: d.pos || 'm',
              l: d.l,
              x: d.x,
              y: d.y,
              z: d.z,
              lyr: d.lyr,
            }
          : {
              pos: prev.pos,
              l: prev.l,
              x: prev.x,
              y: prev.y,
              z: prev.z,
              lyr: prev.lyr,
            };
        st.sprites[d.cha] = Object.assign(layout, {
          cha: d.cha,
          face: d.face,
          pose: d.pose,
          cloth: d.cloth,
          alpha: prev ? prev.alpha : 255,
          tint: prev ? prev.tint : null,
          thumb: pick && pick.body ? pick.body.thumb : prev && prev.thumb,
          entry: pick && pick.body ? pick.body.entry : prev && prev.entry,
          w: pick && pick.body ? pick.body.w : prev && prev.w,
          h: pick && pick.body ? pick.body.h : prev && prev.h,
          bodyOffsetX: pick && pick.body ? pick.body.offsetX : prev ? prev.bodyOffsetX : 0,
          bodyOffsetY: pick && pick.body ? pick.body.offsetY : prev ? prev.bodyOffsetY : 0,
          bodyPivotX: pick && pick.body ? pick.body.pivotX : prev ? prev.bodyPivotX : 0,
          bodyPivotY: pick && pick.body ? pick.body.pivotY : prev ? prev.bodyPivotY : 0,
          sheet: pick && pick.sheet ? pick.sheet : prev ? prev.sheet : null,
        });
        if (!prev && !st.spriteOrder.includes(String(d.cha))) st.spriteOrder.push(String(d.cha));
        if (!prev && !st.layerOrder.includes('sprite:' + String(d.cha))) {
          st.layerOrder.push('sprite:' + String(d.cha));
        }
        st.screen = null;
      } else if (b.type === 'bs_move') {
        const sp = st.sprites[d.cha];
        if (sp) {
          sp.x = (Number(sp.x) || 0) + (Number(d.dx) || 0);
          sp.y = (Number(sp.y) || 0) + (Number(d.dy) || 0);
          if (d.z !== '' && d.z != null) sp.z = d.z;
        }
      } else if (b.type === 'bs_color') {
        const sp = st.sprites[d.cha];
        if (sp) sp.tint = { r: Number(d.r) || 0, g: Number(d.g) || 0, b: Number(d.b) || 0 };
      } else if (b.type === 'bs_ani') {
        const sp = st.sprites[d.cha];
        if (sp) sp.ani = d.no;
      } else if (b.type === 'bs_fade' || b.type === 'bsfade') {
        if (b.type === 'bsfade') {
          st.sprites = {};
          st.spriteOrder = [];
          st.layerOrder = [];
        } else {
          delete st.sprites[d.cha];
          st.spriteOrder = st.spriteOrder.filter((cha) => cha !== String(d.cha));
          st.layerOrder = st.layerOrder.filter((key) => key !== 'sprite:' + String(d.cha));
        }
      } else if (b.type === 'msg') {
        st.msg = d.mode;
      } else if (b.type === 'cha') {
        speakerRun = d.show || d.name || '';
      } else if (b.type === 'dia') {
        st.speaker = speakerRun;
        st.text = d.text || '';
        speakerRun = '';
      } else if (b.type === 'bgm') {
        st.bgm = d.no;
      } else if (b.type === 'bgmstop') {
        st.bgm = null;
      } else if (b.type === 'se') {
        st.se = d.mode === 'end' ? null : d.no;
      } else if (b.type === 'v3d') {
        ['x', 'y', 'z'].forEach((k) => {
          if (d[k] !== '' && d[k] != null) st.camera[k] = Number(d[k]) || 0;
        });
      } else if (b.type === 'motion') {
        ['x', 'y', 'z'].forEach((k) => {
          if (d[k] !== '' && d[k] != null) st.motion[k] = Number(d[k]) || 0;
        });
      } else if (b.type === 'shake') {
        st.shake = { num: Number(d.num) || 1, mode: d.mode, width: Number(d.width) || 0 };
      } else if (b.type === 'snow') {
        st.snow = d.no === '' || d.no == null ? null : d.no;
      } else if (b.type === 'fog') {
        st.fog = true;
      } else if (b.type === 'effect') {
        st.effect = { no: d.no, time: Number(d.time) || 0 };
      } else if (b.type === 'white' || b.type === 'black') {
        // DSL 语义：颜色屏强制清空背景、CG、立绘；颜色屏本身保留。
        st.screen = b.type;
        st.screenAlpha = 1;
        st.bg = null;
        st.bgDiff = null;
        st.cg = null;
        st.cgData = null;
        st.sprites = {};
        st.spriteOrder = [];
        st.layerOrder = [];
      } else if (b.type === 'eyecatch' || b.type === 'movie') {
        st.screen = b.type;
      }
      if (b.type !== 'cha' && b.type !== 'dia') speakerRun = '';
    };

    const hit = sceneOfBlock(block.id);
    const chapter = hit ? hit.chapter : null;
    if (!chapter) {
      let target = null;
      flatten(scene.blocks).forEach((b) => {
        run(b);
        if (bulk) stageStateCache.set(b.id, copyStageState(st));
        else if (b.id === block.id) target = copyStageState(st);
      });
      if (!bulk) {
        target = target || copyStageState(st);
        stageStateCache.set(block.id, target);
        return target;
      }
      return stageStateCache.get(block.id) || st;
    }
    for (const sc of chapter.scenes) {
      speakerRun = '';
      for (const b of flatten(sc.blocks)) {
        run(b);
        if (bulk) {
          const snapshot = copyStageState(st);
          stageStateCache.set(b.id, snapshot);
          if (b.id === block.id) return snapshot;
        } else if (b.id === block.id) {
          const snapshot = copyStageState(st);
          stageStateCache.set(b.id, snapshot);
          return snapshot;
        }
      }
    }
    const fallback = copyStageState(st);
    stageStateCache.set(block.id, fallback);
    return fallback;
  }

  /* 背景名里带的情境决定底色，夜深色配亮字 */
  function bgTint(name) {
    const rules = [
      [/夜/, '#2C3E50'],
      [/教室|学園|廊下|校舎|校門/, '#F3E7D3'],
      [/桜/, '#F6DDE3'],
      [/空/, '#DCE9F5'],
      [/海/, '#CFE3F2'],
      [/店|部屋|工房/, '#EDE1D0'],
      [/神社|石段|駅/, '#E7E0D6'],
      [/列車|車両|扇形庫/, '#E0E4E8'],
      [/町|広場|公園|坂|通学路|路地/, '#E4EBD9'],
    ];
    for (const [re, fill] of rules) if (re.test(name || '')) return fill;
    return '#EFEDE8';
  }


  /* 台词里的 ~ 换行，每个 [注解|正文] 单独成一个 ruby 小字 */
  function stageTextHtml(text) {
    const raw = String(text == null ? '' : text);
    let out = '';
    let pos = 0;
    const re = /\[([^\]\r\n]*)\|([^\]\r\n]*)\]|~/g;
    let m;
    while ((m = re.exec(raw))) {
      const between = raw.slice(pos, m.index);
      if (between) out += esc(between).replace(/\n/g, '<br>');
      if (m[0] === '~') {
        out += '<br>';
      } else if (m[1] || m[2]) {
        if (m[1] && m[2]) out += '<ruby class="stage-ruby">' + esc(m[2]) + '<rt>' + esc(m[1]) + '</rt></ruby>';
        else out += esc(m[2] || m[1]);
      } else {
        out += esc(m[0]);
      }
      pos = re.lastIndex;
    }
    const tail = raw.slice(pos);
    if (tail) out += esc(tail).replace(/\n/g, '<br>');
    return out;
  }

  function stageHasOuterQuotes(text) {
    const raw = String(text == null ? '' : text).trim();
    if (raw.length < 2) return false;
    return (raw[0] === '「' && raw[raw.length - 1] === '」') || (raw[0] === '『' && raw[raw.length - 1] === '』');
  }

  function stageCard(scene, block, stage) {
    const st = stage || stageState(scene, block);
    const bg = bgById(st.bg);
    const fill = bgTint(bg ? bg.name : '');
    const dark = fill === '#2C3E50';
    const bgEntry = st.bg != null && window.WIRING ? window.WIRING.bgEntry(st.bg, st.bgDiff) : null;
    const cgEntry = st.cg && window.WIRING ? window.WIRING.cgEntry(st.cg) : null;
    const conf = window.PROJECT_SETTINGS
      ? window.PROJECT_SETTINGS.get()
      : {
          stage: { width: 1600, height: 900, bottom: 0, anchors: { l: 465, m: 800, r: 1135 } },
          depth: { sprite: 1000, background: 2000, cg: 2000 },
          image: { zoom: 100 },
          sprite: { height: 76, maxWidth: 36, focal: 1000, anchorY: 21, pivotX: 0, pivotY: 0 },
        };
    const SW = conf.stage.width;
    const SH = conf.stage.height;
    const posFrac = {
      l: conf.stage.anchors.l / SW,
      m: conf.stage.anchors.m / SW,
      r: conf.stage.anchors.r / SW,
    };
    const bottomFrac = conf.stage.bottom / SH;
    const clampZ = (value, fallback) => {
      if (value === '' || value == null) return fallback;
      const n = Number(value);
      return Number.isFinite(n) ? Math.max(100, Math.min(10000, n)) : fallback;
    };
    // 实机 l 参数同时决定底图后缀和缩放/深度：
    // 0=L(0.6 倍, z-400)，-1=U(0.5 倍, z-500)，1=默认(1 倍)，2=S(1.4 倍, z+400)。
    const spriteFrames = {
      '0': { factor: 600, z: -400 },
      '-1': { factor: 500, z: -500 },
      '1': { factor: 1000, z: 0 },
      '2': { factor: 1400, z: 400 },
    };
    const frameOf = (s) => spriteFrames[s.l == null || s.l === '' ? '1' : String(s.l)] || spriteFrames['1'];
    const sprites = Object.keys(st.sprites)
      .map((k) => st.sprites[k])
      .sort((a, b) => {
        const az = clampZ(a.z, conf.depth.sprite) + frameOf(a).z;
        const bz = clampZ(b.z, conf.depth.sprite) + frameOf(b).z;
        if (az !== bz) return az - bz;
        return (Number(a.lyr) || 0) - (Number(b.lyr) || 0);
      });
    const cam = st.camera || { x: 0, y: 0, z: 0 };
    const focal = Number(conf.sprite.focal) || 1000;
    const camStyle = (zoomPct, baseZ) => {
      // 背景/CG 也受 v3d 的 z 控制：depth = 图层 z - 相机 z。
      // 全屏图层的 factor 与图层 z 同量级（RFVP 里背景 tile 是 factor≈2050, z≈2000），
      // 所以 scale = factor/depth；相机平移是 1000*v3d/depth，不是 scale*v3d。
      const zoom = (Number(zoomPct) || 100) / 100;
      const factor = Number(baseZ) || 2000;
      const depth = Math.max(1, factor - (Number(cam.z) || 0));
      const scale = zoom * factor / depth;
      const tx = -(1000 * (Number(cam.x) || 0) / depth) * zoom;
      const ty = -(1000 * (Number(cam.y) || 0) / depth) * zoom;
      return 'transform:translate(' + (tx / SW * 100).toFixed(3) + '%,' + (ty / SH * 100).toFixed(3) + '%) scale(' + scale.toFixed(5) + ');transform-origin:50% 50%';
    };
    const hideBox = st.msg === 'boxout' || st.msg === 'effect_boxout';

    const card = el('div', 'stage' + (dark ? ' is-dark' : ''));
    card.style.aspectRatio = SW + ' / ' + SH;
    const parts = [];
    parts.push('<div class="stage__frame">');
    parts.push('<div class="stage__bg" style="background:' + fill + '"></div>');
    if (bgEntry) parts.push('<img class="stage__bg-img" data-bg="' + esc(JSON.stringify(bgEntry)) + '" style="' + camStyle((Number(conf.image && conf.image.zoom) || 100), conf.depth.background) + '" alt="">');

    sprites.forEach((s) => {
      const base = posFrac[s.pos] == null ? 0.5 : posFrac[s.pos];
      const dx = Number(s.x);
      const dy = Number(s.y);
      const baseX = base * SW + (Number.isFinite(dx) ? dx : 0);
      const baseZ = clampZ(s.z, conf.depth.sprite);
      const frame = frameOf(s);
      const depth = Math.max(1, baseZ + frame.z - (Number(cam.z) || 0));
      const factor = (focal * frame.factor) / 1000;
      const c = { scale: factor / depth };
      const camShiftX = (1000 * (Number(cam.x) || 0)) / factor;
      const camShiftY = (1000 * (Number(cam.y) || 0)) / factor;
      const bw = Number(s.w);
      const bh = Number(s.h);
      let posStyle;
      if (bw > 0 && bh > 0) {
        // 实机是“图左上角 + 原始像素偏移”，用图内锚点把角色脸/身体放到舞台上。
        // 贴图原始尺寸远大于 720p，按 z 缩放后允许超出舞台。
        const dh = bh * c.scale;
        // base.chb 的 PrimSetOP: opx 在 var_0e（1100），opy 在 var_0f（l=1 时 800）。
        // RFVP: local = graph.offset - pivot，再按 z 缩放。
        const lv = s.l == null || s.l === '' ? '1' : String(s.l);
        const pivotY = lv === '-1'
          ? 850
          : lv === '0'
            ? (({ 2: 850, 3: 777, 4: 850, 9: 825, 14: 775 })[Number(s.cha)] || 850)
            : 800;
        const left = baseX + ((Number(s.bodyOffsetX) || 0) - 1100) * c.scale - c.scale * camShiftX;
        const top = SH / 2 + c.scale * ((Number.isFinite(dy) ? dy : 0) + (Number(s.bodyOffsetY) || 0) - pivotY) - c.scale * camShiftY;
        posStyle =
          'left:' + (left / SW * 100).toFixed(3) + '%;top:' + (top / SH * 100).toFixed(3) +
          '%;height:' + (dh / SH * 100).toFixed(3) + '%;max-width:none;transform:none';
      } else {
        // 没有 HZC 尺寸时退回旧的比例模型，至少能显示缩略图。
        const heightPct = conf.sprite.height * c.scale;
        const left = baseX - (Number(cam.x) || 0) * c.scale;
        const topPct = (1 - bottomFrac) * 100 - heightPct - (Number(cam.y) || 0) * c.scale / SH * 100;
        posStyle =
          'left:' + (left / SW * 100).toFixed(3) + '%;top:' + topPct.toFixed(3) +
          '%;height:' + heightPct.toFixed(3) + '%;max-width:' + (conf.sprite.maxWidth * c.scale).toFixed(3) + '%;transform:translateX(-50%)';
      }
      if (s.entry) {
        const spec = {
          body: s.entry,
          w: s.w,
          h: s.h,
          face: s.face,
          sheet: s.sheet
            ? {
                entry: s.sheet.entry,
                cellW: s.sheet.cellW,
                cellH: s.sheet.cellH,
                cells: s.sheet.cells,
                cols: s.sheet.cols,
                faceX: s.sheet.faceX,
                faceY: s.sheet.faceY,
              }
            : null,
        };
        parts.push('<canvas class="stage__sprite-img stage__sprite-canvas" data-sprite="' + esc(JSON.stringify(spec)) + '" style="' + posStyle + '" aria-hidden="true"></canvas>');
        return;
      }
      if (s.thumb) {
        parts.push('<img class="stage__sprite-img" src="' + esc(s.thumb) + '" style="' + posStyle + '" alt="">');
      }
    });

    if (st.cg && cgEntry) {
      parts.push('<img class="stage__cg-img" data-cg="' + esc(JSON.stringify(cgEntry)) + '" style="' + camStyle(100, conf.depth.cg) + '" alt="">');
    }

    if (st.screen) {
      parts.push('<div class="stage__screen stage__screen--' + st.screen + '"></div>');
    }


    if (!hideBox && (st.text || st.speaker)) {
      let textHtml = stageTextHtml(st.text);
      if (st.speaker && st.text && !stageHasOuterQuotes(st.text)) textHtml = '「' + textHtml + '」';
      parts.push(
        '<div class="stage__box' + (st.msg === 'middle' ? ' is-middle' : '') + '">' +
          (st.speaker ? '<span class="stage__speaker">' + esc(st.speaker) + '</span>' : '') +
          '<span class="stage__text">' + textHtml + '</span>' +
          '</div>'
      );
    }
    parts.push('</div>');
    card.innerHTML = parts.join('');
    return card;
  }

  /* 这个块引用的资源在扫描结果里接上了没有；只读，不改参数 */
  /* 供 Canvas 预览消费的静态层模型。
     这里只描述“要画什么、按什么顺序、几何在哪”，不生成 DOM；
     z 只参与投影，不参与层排序。 */
  function stageLayers(scene, block, stage) {
    const st = stage || stageState(scene, block);
    const conf = window.PROJECT_SETTINGS
      ? window.PROJECT_SETTINGS.get()
      : {
          stage: { width: 1600, height: 900, bottom: 0, anchors: { l: 465, m: 800, r: 1135 } },
          depth: { sprite: 1000, background: 2000, cg: 2000 },
          image: { zoom: 100 },
          sprite: { height: 76, maxWidth: 36, focal: 1000 },
        };
    const SW = conf.stage.width;
    const SH = conf.stage.height;
    const bg = bgById(st.bg);
    const fill = bgTint(bg ? bg.name : '');
    const dark = fill === '#2C3E50';
    const cam = st.camera || { x: 0, y: 0, z: 0 };
    const clampZ = (value, fallback) => {
      if (value === '' || value == null) return fallback;
      const n = Number(value);
      return Number.isFinite(n) ? Math.max(100, Math.min(10000, n)) : fallback;
    };
    const spriteFrames = {
      '0': { factor: 600, z: -400 },
      '-1': { factor: 500, z: -500 },
      '1': { factor: 1000, z: 0 },
      '2': { factor: 1400, z: 400 },
    };
    const frameOf = (s) => spriteFrames[s.l == null || s.l === '' ? '1' : String(s.l)] || spriteFrames['1'];
    const posFrac = {
      l: conf.stage.anchors.l / SW,
      m: conf.stage.anchors.m / SW,
      r: conf.stage.anchors.r / SW,
    };
    const bgFactor = Number(conf.depth.background) || 2000;
    const camDepth = Math.max(1, bgFactor - (Number(cam.z) || 0));
    const imageZoom = (Number(conf.image && conf.image.zoom) || 100) / 100;
    const bgScale = imageZoom * bgFactor / camDepth;
    const bgTx = -(1000 * (Number(cam.x) || 0) / camDepth) * imageZoom;
    const bgTy = -(1000 * (Number(cam.y) || 0) / camDepth) * imageZoom;
    const layers = [];
    const sequence = new Map();
    (st.layerOrder || []).forEach((key, index) => sequence.set(key, index));
    const seqOf = (key, fallback) => (sequence.has(key) ? sequence.get(key) : fallback);
    const bgEntry = st.bg != null && window.WIRING ? window.WIRING.bgEntry(st.bg, st.bgDiff) : null;
    if (bgEntry) {
      layers.push({
        kind: 'bg', order: seqOf('bg', 0), entry: bgEntry,
        scale: bgScale, tx: bgTx, ty: bgTy, zoom: imageZoom,
      });
    }

    const order = (st.spriteOrder || []).filter((k) => st.sprites[k]);
    Object.keys(st.sprites || {}).forEach((k) => {
      if (!order.includes(k)) order.push(k);
    });
    order.forEach((key) => {
      const s = st.sprites[key];
      if (!s) return;
      const base = posFrac[s.pos] == null ? 0.5 : posFrac[s.pos];
      const dx = Number(s.x);
      const dy = Number(s.y);
      const baseX = base * SW + (Number.isFinite(dx) ? dx : 0);
      const baseZ = clampZ(s.z, conf.depth.sprite);
      const frame = frameOf(s);
      const depth = Math.max(1, baseZ + frame.z - (Number(cam.z) || 0));
      const factor = ((Number(conf.sprite.focal) || 1000) * frame.factor) / 1000;
      const scale = factor / depth;
      const camShiftX = (1000 * (Number(cam.x) || 0)) / factor;
      const camShiftY = (1000 * (Number(cam.y) || 0)) / factor;
      const bw = Number(s.w);
      const bh = Number(s.h);
      let left;
      let top;
      let width;
      let height;
      if (bw > 0 && bh > 0) {
        const lv = s.l == null || s.l === '' ? '1' : String(s.l);
        const pivotY = lv === '-1'
          ? 850
          : lv === '0'
            ? (({ 2: 850, 3: 777, 4: 850, 9: 825, 14: 775 })[Number(s.cha)] || 850)
            : 800;
        left = baseX + ((Number(s.bodyOffsetX) || 0) - 1100) * scale - scale * camShiftX;
        top = SH / 2 + scale * ((Number.isFinite(dy) ? dy : 0) + (Number(s.bodyOffsetY) || 0) - pivotY) - scale * camShiftY;
        width = bw * scale;
        height = bh * scale;
      } else {
        height = conf.sprite.height * scale * SH / 100;
        width = Math.min(conf.sprite.maxWidth * SW / 100, bw > 0 ? bw * scale : height);
        left = baseX - (Number(cam.x) || 0) * scale;
        top = SH * (1 - (conf.stage.bottom / SH)) - height - (Number(cam.y) || 0) * scale;
      }
      layers.push({
        kind: 'sprite', order: seqOf('sprite:' + String(s.cha), 1000 + layers.length), key: String(s.cha), cha: s.cha,
        entry: s.entry, sheet: s.sheet, face: s.face, w: s.w, h: s.h,
        left, top, width, height, scale, z: baseZ + frame.z,
        alpha: s.alpha == null ? 255 : Number(s.alpha),
        tint: s.tint || null,
      });
    });

    const cgEntry = st.cg && window.WIRING ? window.WIRING.cgEntry(st.cg) : null;
    if (cgEntry) {
      const data = st.cgData || {};
      const zoom = (Number(data.zoom) || 2000) / 2000;
      layers.push({
        kind: 'cg', order: seqOf('cg', 2000 + layers.length), entry: cgEntry,
        x: Number(data.x) || 0, y: Number(data.y) || 0,
        zoom: zoom * (Number(conf.image && conf.image.zoom) || 100) / 100,
        camDepth: Math.max(1, (Number(conf.depth.cg) || 2000) - (Number(cam.z) || 0)),
      });
    }
    layers.sort((a, b) => a.order - b.order);

    const boxout = st.msg === 'boxout' || st.msg === 'effect_boxout';
    return {
      width: SW,
      height: SH,
      fill,
      dark,
      bgEntry,
      bgRequested: st.bg != null && !bgEntry,
      cgRequested: !!st.cg && !cgEntry,
      layers,
      screen: st.screen || '',
      screenAlpha: st.screenAlpha == null ? 1 : Number(st.screenAlpha),
      motion: st.motion || { x: 0, y: 0, z: 0 },
      shake: st.shake || null,
      snow: st.snow || null,
      fog: !!st.fog,
      effect: st.effect || null,
      effectFlash: st.effectFlash || 0,
      message: {
        mode: st.msg,
        speaker: st.speaker || '',
        text: st.text || '',
        boxVisible: !boxout,
        textVisible: !boxout && !!(st.text || st.speaker),
      },
    };
  }

  function refOfBlock(block) {
    const d = block.data || {};
    if (block.type === 'bg') {
      if (d.id == null || d.id === '') return { ok: false, text: '还没选背景' };
      return window.WIRING ? window.WIRING.bgRef(d.id, d.diff) : { ok: false, text: '没有接线路由' };
    }
    if (block.type === 'cg') {
      if (!d.name) return { ok: false, text: '还没选 CG' };
      return window.WIRING ? window.WIRING.cgRef(d.name) : { ok: false, text: '没有接线路由' };
    }
    if (block.type === 'bs') {
      const m = window.MAPPING;
      if (!m || !m.has()) return { ok: false, text: '项目没有映射表，立绘编号无法解析' };
      const row = m.sprite(d.cha, d.pose, d.cloth);
      if (!row) return { ok: false, text: '映射表没有 立绘 ' + d.cha + '/' + d.pose + '/' + d.cloth };
      if (!row.body) return { ok: false, text: '映射表 立绘 ' + d.cha + '/' + d.pose + '/' + d.cloth + ' 没有 body' };
      const hit = window.RES ? window.RES.find(row.body) : null;
      return hit
        ? { ok: true, text: '映射表 立绘 ' + d.cha + '/' + d.pose + '/' + d.cloth + ' → ' + row.body + ' → ' + hit.archive.file }
        : { ok: false, text: '映射表 立绘 ' + d.cha + '/' + d.pose + '/' + d.cloth + ' → ' + row.body + '；归档里没有' };
    }
    if (block.type === 'cha') {
      const has = d.voice !== '' && d.voice != null;
      if (!has || !mapVoice(d.voice)) return null;
      return window.WIRING ? window.WIRING.voiceRef(d.voice) : null;
    }
    if (block.type === 'se' || block.type === 'bgm') {
      if (d.no == null || d.no === '') return { ok: false, text: '还没填编号' };
      return window.WIRING ? window.WIRING.audioRef(block.type, d.no) : { ok: false, text: '没有接线路由' };
    }
    return null;
  }

  function wireSet(block) {
    const ref = refOfBlock(block);
    if (!ref) return null;
    const fs = el('div', 'fieldset wire-set');
    fs.appendChild(el('div', 'fieldset__legend', '接线'));
    fs.appendChild(
      el('div', 'wire' + (ref.ok ? '' : ' is-broken'), '<span class="wire__dot"></span><span class="wire__text">' + esc(ref.text) + '</span>')
    );
    return fs;
  }

  function allScenes() {
    const out = [];
    CHAPTERS.forEach((ch) => (ch.scenes || []).forEach((sc) => out.push({ id: sc.id, no: sc.no, title: sc.title, chapter: ch })));
    return out;
  }

  function sceneShortOf(id) {
    const s = allScenes().find((x) => x.id === id);
    return s ? s.no + ' ' + s.title : '';
  }

  function flatten(blocks, out) {
    out = out || [];
    (blocks || []).forEach((b) => {
      out.push(b);
      if (b.children) flatten(b.children, out);
    });
    return out;
  }

  function sceneOfBlock(blockId) {
    for (const ch of CHAPTERS) {
      for (const sc of ch.scenes || []) {
        if (flatten(sc.blocks).some((b) => b.id === blockId)) return { chapter: ch, scene: sc };
      }
    }
    return null;
  }

  function previousBlock(blockId) {
    for (const ch of CHAPTERS) {
      for (const sc of ch.scenes || []) {
        const list = flatten(sc.blocks);
        const at = list.findIndex((b) => b.id === blockId);
        if (at > 0) return { chapter: ch, scene: sc, block: list[at - 1] };
        if (at === 0) return null;
      }
    }
    return null;
  }

  function listOfBlock(blockId) {
    for (const ch of CHAPTERS) {
      for (const sc of ch.scenes || []) {
        const found = searchList(sc.blocks || [], blockId);
        if (found) return { list: found, scene: sc, chapter: ch };
      }
    }
    return null;
  }

  function searchList(list, id) {
    for (const b of list) {
      if (b.id === id) return list;
      if (b.children) {
        const hit = searchList(b.children, id);
        if (hit) return hit;
      }
    }
    return null;
  }

  function countBlocks(ch) {
    return (ch.scenes || []).reduce((n, sc) => n + flatten(sc.blocks).length, 0);
  }

  function charCount(ch) {
    let n = 0;
    (ch.scenes || []).forEach((sc) =>
      flatten(sc.blocks).forEach((b) => {
        if (b.data && typeof b.data.text === 'string') n += b.data.text.length;
        if (b.data && Array.isArray(b.data.options)) b.data.options.forEach((o) => (n += (o.text || '').length));
      })
    );
    return n;
  }

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

