/* ==========================================================================
   hcb-ir-editor · 右栏 / 字段 / 立绘选择器
   从 renderer.js 拆出；classic script，与同目录其它文件共享全局词法作用域。
   ========================================================================== */

'use strict';

  /* ------------------------------------------------------------------ *
   * 右栏
   * ------------------------------------------------------------------ */

  const inspector = document.getElementById('inspector');

  /* 点组合框外面就收起候选列表；只装一次，避免每次重绘累积监听。 */
  document.addEventListener(
    'pointerdown',
    (e) => {
      document.querySelectorAll('.combo.is-open').forEach((box) => {
        if (box.contains(e.target)) return;
        box.classList.remove('is-open');
        const btn = box.querySelector('.combo__toggle');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
      document.querySelectorAll('.diff-box.is-open').forEach((box) => {
        if (box.contains(e.target)) return;
        box.classList.remove('is-open');
        const panel = box.querySelector('.diff-panel');
        if (panel) panel.hidden = true;
      });
    },
    true
  );

  function renderInspector() {
    normalizeSelection();
    if (typeof renderPreview === 'function') renderPreview();
    closeSelect(true);
    closeMenu();
    closeBgmPanel();
    inspector.innerHTML = '';
    const picked = selectedBlocks();
    if (picked.length > 1) {
      renderMultiInspector(picked);
      hydrateSpriteImages(inspector);
      return;
    }
    const hit = currentBlock();

    if (!hit) {
      inspector.appendChild(el('div', 'empty', '<div class="empty__glyph">' + icon('message-square-text') + '</div>选一个功能块，这里显示它的参数'));
      return;
    }

    const { block, scene } = hit;
    const v = viewOf(block);
    const def = v.def;

    const head = el('div', 'inspector-head');
    head.innerHTML =
      '<div class="inspector-head__row">' +
      '<span class="inspector-kind" data-type="' + block.type + '">' + icon(def.icon, 'icon icon--12') + esc(block.type) + '</span>' +
      '<span class="inspector-path">' + esc(scene.no + ' ' + scene.title) + '</span>' +
      '</div>' +
      '<h2 class="inspector-title">' + esc(v.speaker ? v.speaker + '：' + v.text : v.text) + '</h2>' +
      (v.code ? '<pre class="inspector-code">' + esc(v.code.join('\n')) + '</pre>' : '');
    inspector.appendChild(head);

    const body = el('div', 'inspector-body');

    const wire = wireSet(block);
    if (wire) body.appendChild(wire);

    if (!def.fields.length) body.appendChild(el('p', 'note-line', '这个原语没有参数，改不了什么'));

    const groups = [];
    def.fields.forEach((f) => {
      if (f.show && !f.show(block.data || {})) return;
      const name = f.group || '参数';
      let g = groups.find((x) => x.name === name);
      if (!g) groups.push((g = { name, fields: [] }));
      g.fields.push(f);
    });

    groups.forEach((g) => {
      const fs = el('div', 'fieldset');
      fs.appendChild(el('div', 'fieldset__legend', esc(g.name)));
      g.fields.forEach((f) => {
        const node = fieldNode(f, block);
        if (f.disabled && f.disabled(block.data || {})) {
          node.classList.add('field--disabled');
          node.querySelectorAll('input,button,select,textarea').forEach((ctl) => {
            ctl.disabled = true;
          });
        }
        fs.appendChild(node);
      });
      body.appendChild(fs);
    });

    inspector.appendChild(body);

    const foot = el('div', 'inspector-foot');
    const dup = el('button', 'btn-ghost', icon('copy', 'icon icon--14') + '<span>复制</span>');
    dup.type = 'button';
    dup.addEventListener('click', () => {
      const hitList = listOfBlock(block.id);
      if (!hitList) return;
      const copy = JSON.parse(JSON.stringify(block));
      copy.id = nid();
      if (copy.children) copy.children = reid(copy.children);
      hitList.list.splice(hitList.list.indexOf(block) + 1, 0, copy);
      state.blockId = copy.id;
      state.selectedIds = [copy.id];
      state.anchorId = copy.id;
      touch();
      renderMain();
      renderInspector();
      renderChapters();
    });

    const del = el('button', 'btn-ghost', icon('trash-2', 'icon icon--14') + '<span>删除</span>');
    del.type = 'button';
    del.addEventListener('click', () => {
      const hitList = listOfBlock(block.id);
      if (!hitList) return;
      const i = hitList.list.indexOf(block);
      hitList.list.splice(i, 1);
      const ch = currentChapter();
      const next = hitList.list[i] || hitList.list[i - 1] || (ch && ch.scenes[0] ? flatten(ch.scenes[0].blocks)[0] : null);
      state.blockId = next ? next.id : null;
      state.selectedIds = next ? [next.id] : [];
      state.anchorId = next ? next.id : null;
      touch();
      renderMain();
      renderInspector();
      renderChapters();
    });

    foot.appendChild(dup);
    foot.appendChild(del);
    inspector.appendChild(foot);
    hydrateSpriteImages(inspector);
  }

  function fieldNode(field, block) {
    const stacked = field.type === 'switch' || field.type === 'options' || field.full;
    const wrap = el('div', 'field' + (stacked ? '' : ' field--row'));

    if (field.type !== 'switch') {
      wrap.appendChild(el('label', 'field__label', esc(field.label || '') + (field.req ? '<span class="field__req">*</span>' : '')));
    }

    const ctl = stacked ? wrap : el('div', 'field__ctl');
    const value = block.data ? block.data[field.key] : undefined;
    const commit = (v) => {
      if (!block.data) block.data = {};
      block.data[field.key] = v;
      patchBlock(block);
      if (field.rerender) renderInspector();
    };

    if (field.type === 'textarea') {
      const ta = el('textarea', 'control');
      ta.value = value == null ? '' : value;
      if (field.placeholder) ta.placeholder = field.placeholder;
      if (field.rows) ta.rows = field.rows;
      ta.addEventListener('input', () => commit(ta.value));
      bindEmphasisShortcut(ta);
      ctl.appendChild(ta);
    } else if (field.type === 'text') {
      const inp = el('input', 'control' + (field.mono ? ' control--mono' : ''));
      inp.type = 'text';
      inp.value = value == null ? '' : value;
      if (field.placeholder) inp.placeholder = field.placeholder;
      inp.addEventListener('input', () => commit(inp.value));
      bindEmphasisShortcut(inp);
      if (field.list) {
        const listId = 'dl-' + field.key + '-' + block.id;
        inp.setAttribute('list', listId);
        const dl = document.createElement('datalist');
        dl.id = listId;
        const source = field.list === 'cg' ? cgNames() : field.list === 'labels' ? allLabels() : [];
        source.forEach((name) => {
          const o = document.createElement('option');
          o.value = name;
          dl.appendChild(o);
        });
        ctl.appendChild(dl);
      }
      ctl.appendChild(inp);
    } else if (field.type === 'combo') {
      const raw = value == null ? '' : String(value);
      const box = el('div', 'combo' + (raw === '' && field.allowEmpty ? ' is-default' : '') + (field.unit ? ' has-unit' : ''));
      const inp = el('input', 'control control--mono combo__input');
      inp.type = 'text';
      if (field.numeric) inp.inputMode = 'numeric';
      inp.value = raw;
      inp.placeholder = field.placeholder || '';
      if (field.unit) inp.setAttribute('aria-label', (field.label || '') + '（' + field.unit + '）');
      const toggle = el('button', 'combo__toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-label', '展开候选值');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.innerHTML = icon('chevron-down', 'icon icon--12');
      const menu = el('div', 'combo__menu');
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', (field.label || '') + '候选值');

      const options = (typeof field.options === 'function' ? field.options() : field.options || []).slice();
      if (raw !== '' && !options.some((o) => String(o.value) === raw)) options.unshift({ value: raw, label: raw });
      const byValue = new Map(options.map((o) => [String(o.value), o]));

      const commitText = () => {
        const text = inp.value.trim();
        box.classList.toggle('is-default', text === '' && !!field.allowEmpty);
        if (text === '') commit('');
        else if (field.numeric && /^-?\d+(\.\d+)?$/.test(text)) commit(Number(text));
        else commit(text);
      };

      const closeMenu = () => {
        box.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      };
      const openMenu = () => {
        box.classList.add('is-open');
        toggle.setAttribute('aria-expanded', 'true');
      };
      const setValue = (next) => {
        inp.value = String(next == null ? '' : next);
        box.classList.toggle('is-default', inp.value === '' && !!field.allowEmpty);
        commit(inp.value === '' ? '' : field.numeric ? Number(inp.value) : inp.value);
        buildMenu();
        closeMenu();
        inp.focus();
      };
      const buildMenu = () => {
        menu.innerHTML = options
          .map((o) => {
            const on = String(o.value) === (inp.value === '' ? '' : String(inp.value));
            return (
              '<button class="combo__option' + (on ? ' is-on' : '') + '" type="button" role="option" data-value="' + esc(String(o.value)) + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
              '<span>' + esc(o.label == null ? String(o.value) : o.label) + '</span>' +
              (on ? icon('check', 'icon icon--12') : '') +
              '</button>'
            );
          })
          .join('');
      };

      buildMenu();
      menu.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-value]');
        if (!opt) return;
        const hit = byValue.get(opt.dataset.value);
        setValue(hit ? hit.value : opt.dataset.value);
      });
      inp.addEventListener('input', commitText);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          openMenu();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          commitText();
          closeMenu();
        } else if (e.key === 'Escape') {
          closeMenu();
        }
      });
      toggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (box.classList.contains('is-open')) closeMenu();
        else openMenu();
      });
      box.appendChild(inp);
      if (field.unit) box.appendChild(el('span', 'combo__unit', esc(field.unit)));
      box.appendChild(toggle);
      box.appendChild(menu);
      ctl.appendChild(box);
    } else if (field.type === 'bgPick') {
      const rows = bgPickerRows();
      if (!rows.length) {
        const inp = el('input', 'control control--mono');
        inp.type = field.numeric ? 'number' : 'text';
        inp.value = value == null ? '' : value;
        if (field.min != null) inp.min = field.min;
        inp.addEventListener('input', () =>
          commit(inp.value === '' ? '' : field.numeric ? Number(inp.value) : inp.value)
        );
        ctl.appendChild(inp);
      } else {
        const currentId = value == null || value === '' ? '' : String(value);
        const current = rows.find((r) => String(r.id) === currentId) || null;
        const btn = el('button', 'bg-pick');
        btn.type = 'button';
        const thumb = el('span', 'bg-pick__thumb');
        thumb.style.background = current ? current.swatch : 'var(--color-hover-grey)';
        if (current && current.entry) {
          bgThumb(current).then((url) => {
            if (!url) return;
            thumb.style.background = 'var(--color-hover-grey)';
            const img = el('img');
            img.alt = '';
            img.src = url;
            thumb.replaceChildren(img);
          });
        }
        const meta = current ? current.id + '　' + current.name : currentId ? '背景 ' + currentId + '（未接线）' : '选择背景';
        const sub = current ? [current.file, current.entry ? current.entry.w + '×' + current.entry.h : ''].filter(Boolean).join(' · ') : '从已接线背景中选择';
        btn.innerHTML =
          '<span class="bg-pick__text"><b>' + esc(meta) + '</b><em>' + esc(sub) + '</em></span>' +
          '<span class="bg-pick__cue">' + (current ? '更换' : '选择') + '</span>';
        btn.insertBefore(thumb, btn.firstChild);
        btn.addEventListener('click', () =>
          openBgPicker({
            rows,
            current: currentId,
            onPick: (id) => {
              commit(field.numeric ? Number(id) : id);
              renderInspector();
            },
          })
        );
        if (!current && currentId) btn.classList.add('is-missing');
        ctl.appendChild(btn);
      }
    } else if (field.type === 'diffPick') {
      const bgId = block.data ? block.data.id : '';
      const rows = bgDiffRows(bgId);
      const rawDiff = value == null ? '' : String(value);
      if (rawDiff && !rows.some((r) => String(r.value) === rawDiff)) {
        rows.push({ value: rawDiff, label: '差分 ' + rawDiff, file: '', entry: null, swatch: bgTint('差分 ' + rawDiff) });
      }
      if (!rows.length) {
        const inp = el('input', 'control control--mono');
        inp.type = 'text';
        inp.value = value == null ? '' : value;
        inp.placeholder = field.placeholder || '';
        inp.addEventListener('input', () => commit(inp.value));
        ctl.appendChild(inp);
      } else {
        const raw = rawDiff;
        const current = rows.find((r) => String(r.value) === raw) || null;
        const box = el('div', 'diff-box');
        const btn = el('button', 'diff-pick');
        btn.type = 'button';
        btn.setAttribute('aria-haspopup', 'listbox');
        const thumb = el('span', 'diff-pick__thumb');
        thumb.style.background = current ? current.swatch : 'var(--color-hover-grey)';
        if (current && current.entry) {
          bgThumb(current).then((url) => {
            if (!url) return;
            const img = el('img');
            img.alt = '';
            img.src = url;
            thumb.replaceChildren(img);
          });
        }
        const label = current ? current.label : raw ? '差分 ' + raw + '（未接线）' : '原图';
        const sub = current ? [current.file, current.entry ? current.entry.w + '×' + current.entry.h : ''].filter(Boolean).join(' · ') : '选择差分图';
        btn.innerHTML =
          '<span class="diff-pick__text"><b>' + esc(label) + '</b><em>' + esc(sub) + '</em></span>' +
          '<span class="diff-pick__cue">' + icon('chevron-down', 'icon icon--12') + '</span>';
        btn.insertBefore(thumb, btn.firstChild);
        const panel = el('div', 'diff-panel');
        panel.hidden = true;
        panel.setAttribute('role', 'listbox');
        panel.innerHTML = rows
          .map((r) => {
            const on = String(r.value) === raw;
            return (
              '<button class="diff-row' + (on ? ' is-on' : '') + '" type="button" role="option" data-value="' + esc(String(r.value)) + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
              '<span class="diff-row__shot" style="background:' + esc(r.swatch) + '">' +
              (r.entry ? '<img data-diff="' + esc(String(r.value)) + '" alt="">' : '<span class="diff-row__missing">无图</span>') +
              '</span>' +
              '<span class="diff-row__meta"><b>' + esc(r.label) + '</b><em>' + esc([r.file, r.entry ? r.entry.w + '×' + r.entry.h : ''].filter(Boolean).join(' · ')) + '</em></span>' +
              '</button>'
            );
          })
          .join('');
        rows.forEach((r) => {
          if (!r.entry) return;
          bgThumb(r).then((url) => {
            if (!url) return;
            const img = panel.querySelector('img[data-diff="' + r.value + '"]');
            if (img && img.isConnected) img.src = url;
          });
        });
        btn.addEventListener('click', () => {
          const opening = panel.hidden;
          document.querySelectorAll('.diff-box.is-open').forEach((b) => {
            b.classList.remove('is-open');
            const p = b.querySelector('.diff-panel');
            if (p) p.hidden = true;
          });
          if (opening) {
            box.classList.add('is-open');
            panel.hidden = false;
          }
        });
        panel.addEventListener('click', (e) => {
          const row = e.target.closest('[data-value]');
          if (!row) return;
          commit(row.dataset.value);
          renderInspector();
        });
        if (!current && raw) btn.classList.add('is-missing');
        box.appendChild(btn);
        box.appendChild(panel);
        ctl.appendChild(box);
      }
    } else if (field.type === 'bgmPick') {
      const tracks = bgmTrackRows();
      if (!tracks.length) {
        // 没有映射表/没有接线的曲目时，保留原来的编号输入。
        const inp = el('input', 'control control--mono');
        inp.type = 'number';
        inp.value = value == null ? '' : value;
        if (field.min != null) inp.min = field.min;
        if (field.placeholder) inp.placeholder = field.placeholder;
        inp.addEventListener('input', () => commit(inp.value === '' ? '' : Number(inp.value)));
        ctl.appendChild(inp);
      } else {
        const currentNo = value === '' || value == null ? null : Number(value);
        const current = tracks.find((t) => t.no === currentNo) || null;
        const btn = el('button', 'bgm-pick');
        btn.type = 'button';
        btn.setAttribute('aria-haspopup', 'dialog');
        const displayName = current && current.name && current.name !== 'BGM ' + current.no ? current.name : '';
        const title = current
          ? 'BGM ' + padNo(current.no) + (displayName ? ' · ' + displayName : '')
          : currentNo == null
            ? '选择 BGM'
            : 'BGM ' + currentNo + ' · 未接线';
        const sub = current ? (current.file || '') : '从已接线曲目中选择';
        btn.innerHTML =
          '<span class="bgm-pick__icon">' + icon('music', 'icon icon--14') + '</span>' +
          '<span class="bgm-pick__text"><b>' + esc(title) + '</b><em>' + esc(sub) + '</em></span>' +
          '<span class="bgm-pick__cue">' + (current ? '更换' : '选择') + '</span>';
        const timeEl = btn.querySelector('.bgm-pick__text');
        if (current) {
          bgmDuration(current).then((sec) => {
            if (!timeEl || !timeEl.isConnected) return;
            const em = timeEl.querySelector('em');
            if (em && sec != null) em.textContent = [current.file, fmtBgmTime(sec)].filter(Boolean).join(' · ');
          });
        }
        const box = el('div', 'bgm-box');
        const panel = el('div', 'bgm-panel');
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', () => {
          if (!panel.hidden) {
            closeBgmPanel();
            return;
          }
          closeBgmPanel();
          panel.hidden = false;
          btn.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
          buildBgmPanel(panel, {
            tracks,
            current: currentNo,
            onPick: (no) => {
              commit(no);
              renderInspector();
            },
          });
        });
        if (!current && currentNo != null) btn.classList.add('is-missing');
        box.appendChild(btn);
        box.appendChild(panel);
        ctl.appendChild(box);
      }
    } else if (field.type === 'number') {
      // 导入的脚本里有 nil 这类非数字，用文本框原样显示，不硬塞进 number 控件
      const numeric = value === '' || value == null || typeof value === 'number' || /^-?\d+(\.\d+)?$/.test(String(value));
      const inp = el('input', 'control control--mono');
      if (numeric) {
        inp.type = 'number';
        inp.value = value == null ? '' : value;
        if (field.min != null) inp.min = field.min;
        if (field.max != null) inp.max = field.max;
        if (field.step != null) inp.step = field.step;
        if (fieldScrubs(field)) bindNumberScrub(inp);
        inp.addEventListener('input', () => commit(inp.value === '' ? '' : Number(inp.value)));
      } else {
        inp.type = 'text';
        inp.value = String(value);
        inp.addEventListener('input', () => commit(inp.value));
      }
      if (field.unit) {
        const row = el('div', 'unit-row');
        row.appendChild(inp);
        row.appendChild(el('span', 'unit', esc(field.unit)));
        ctl.appendChild(row);
      } else {
        ctl.appendChild(inp);
      }
    } else if (field.type === 'vector') {
      const box = el('div', 'field__vector');
      (field.keys || []).forEach((key, i) => {
        const raw = block.data && block.data[key] != null ? block.data[key] : '';
        const numeric = raw === '' || typeof raw === 'number' || /^-?\d+(\.\d+)?$/.test(String(raw));
        const inp = el('input', 'control control--mono');
        inp.type = numeric ? 'number' : 'text';
        inp.value = raw;
        if (numeric) {
          if (field.min != null) inp.min = field.min;
          if (field.max != null) inp.max = field.max;
          if (fieldScrubs(field, key)) bindNumberScrub(inp);
        }
        const place = (field.places || [])[i] || key;
        inp.placeholder = place;
        inp.title = place;
        inp.setAttribute('aria-label', (field.label || '') + ' ' + place);
        inp.addEventListener('input', () => {
          if (!block.data) block.data = {};
          block.data[key] = raw === '' || numeric ? (inp.value === '' ? '' : Number(inp.value)) : inp.value;
          patchBlock(block);
        });
        box.appendChild(inp);
      });
      ctl.appendChild(box);
    } else if (field.type === 'select') {
      if (field.mapped && !hasMapping()) {
        const inp = el('input', 'control' + (field.numeric ? ' control--mono' : ''));
        inp.type = field.numeric ? 'number' : 'text';
        inp.value = value == null ? '' : value;
        inp.addEventListener('input', () =>
          commit(field.numeric ? (inp.value === '' ? '' : Number(inp.value)) : inp.value)
        );
        ctl.appendChild(inp);
        return wrap;
      }
      const options = (typeof field.options === 'function' ? field.options() : field.options || []).slice();
      if (!field.req) options.unshift({ value: '', label: '—' });
      // 导入的脚本可能带表里没有的编号或名字，原样留在下拉里
      if (value !== '' && value != null && !options.some((o) => String(o.value) === String(value))) {
        options.unshift({ value: String(value), label: String(value) });
      }
      const sel = makeSelect(options, value == null ? '' : value, commit);
      ctl.appendChild(sel);
    } else if (field.type === 'sprite') {
      if (!hasMapping()) {
        const box = el('div', 'sprite-numbers');
        [
          ['cha', '角色'],
          ['pose', '姿势'],
          ['cloth', '服装'],
          ['face', '表情'],
        ].forEach(([key, label]) => {
          const item = el('label', 'sprite-numbers__item');
          item.appendChild(el('span', 'sprite-numbers__label', label));
          const inp = el('input', 'control control--mono');
          inp.type = 'number';
          const raw = block.data ? block.data[key] : '';
          inp.value = raw == null ? '' : raw;
          inp.addEventListener('input', () => {
            if (!block.data) block.data = {};
            block.data[key] = inp.value === '' ? '' : Number(inp.value);
            patchBlock(block);
          });
          item.appendChild(inp);
          box.appendChild(item);
        });
        ctl.appendChild(box);
        return wrap;
      }
      const hit = spritePick(block);
      const body = hit && hit.body;
      if (!spriteSource().length) {
        ctl.appendChild(el('span', 'field__note', '先扫描游戏目录'));
        return wrap;
      }
      const btn = el('button', 'sprite-pick');
      btn.type = 'button';
      const label = hit ? esc(hit.ch.name + ' ' + hit.cloth) : '';
      const size = body ? body.w + '×' + body.h : '缺图';
      btn.innerHTML = hit
        ? (body && body.thumb
            ? '<img class="sprite-pick__thumb" src="' + esc(body.thumb) + '" alt="">'
            : '<img class="sprite-pick__thumb"' + (body && body.entry ? ' data-res="' + esc(JSON.stringify(body.entry)) + '"' : '') + ' alt="">') +
          '<span class="sprite-pick__text"><b>' + label + '</b><em>' + size + '</em></span>' +
          '<span class="sprite-pick__cue">更换</span>'
        : '<span class="sprite-pick__empty">选择立绘</span><span class="sprite-pick__cue">选择</span>';
      btn.addEventListener('click', () => openSpritePicker(block));
      ctl.appendChild(btn);
    } else if (field.type === 'chaPick') {
      if (!hasMapping()) {
        const inp = el('input', 'control control--mono');
        inp.type = 'number';
        inp.value = value == null ? '' : value;
        inp.addEventListener('input', () => commit(inp.value === '' ? '' : Number(inp.value)));
        ctl.appendChild(inp);
        return wrap;
      }
      const box = el('div', 'cha-pick');
      const img = el('img', 'cha-pick__thumb');
      img.alt = '';
      const paintImg = () => {
        const ch = spriteCharByCha(block.data[field.key]);
        const first = ch ? ch.bodies[(ch.poseNos[0] == null ? 1 : ch.poseNos[0]) + '|' + (ch.clothNos[0] == null ? 0 : ch.clothNos[0])] : null;
        if (first && first.thumb) {
          img.src = first.thumb;
          img.hidden = false;
        } else if (first && first.entry) {
          img.removeAttribute('src');
          img.dataset.res = JSON.stringify(first.entry);
          img.hidden = false;
          hydrateSpriteImages(box);
        } else {
          img.hidden = true;
        }
      };
      paintImg();
      const options = spriteSource().filter((c) => c.cha != null).map((c) => ({ value: c.cha, label: c.name }));
      const sel = options.length
        ? makeSelect(options, block.data[field.key], (v) => {
            if (!block.data) block.data = {};
            block.data[field.key] = Number(v);
            paintImg();
            patchBlock(block);
          })
        : el('span', 'field__note', '先扫描游戏目录');
      box.appendChild(img);
      box.appendChild(sel);
      ctl.appendChild(box);
    } else if (field.type === 'segmented') {
      const box = el('div', 'segmented');
      box.setAttribute('role', 'radiogroup');
      const current = value == null ? '' : value;
      (field.options || []).forEach((raw) => {
        const opt = typeof raw === 'string' ? { value: raw, label: raw } : raw;
        const b = el('button', 'segmented__item' + (opt.value === current ? ' is-on' : ''));
        b.type = 'button';
        b.textContent = opt.label;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', opt.value === current ? 'true' : 'false');
        b.addEventListener('click', () => {
          commit(opt.value);
          Array.prototype.forEach.call(box.children, (c) => {
            const on = c === b;
            c.classList.toggle('is-on', on);
            c.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        });
        box.appendChild(b);
      });
      ctl.appendChild(box);
    } else if (field.type === 'switch') {
      const row = el('div', 'switch-row');
      row.appendChild(
        el('div', 'switch-row__text', '<div class="switch-row__name">' + esc(field.label) + '</div>' + (field.desc ? '<div class="switch-row__desc">' + esc(field.desc) + '</div>' : ''))
      );
      const sw = el('button', 'switch' + (value ? ' is-on' : ''));
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', value ? 'true' : 'false');
      sw.setAttribute('aria-label', field.label || '开关');
      sw.addEventListener('click', () => {
        const next = !block.data[field.key];
        commit(next);
        sw.classList.toggle('is-on', next);
        sw.setAttribute('aria-checked', next ? 'true' : 'false');
      });
      row.appendChild(sw);
      ctl.appendChild(row);
    } else if (field.type === 'slider') {
      const row = el('div', 'slider-row');
      const range = el('input', 'slider');
      range.type = 'range';
      range.min = field.min != null ? field.min : 0;
      range.max = field.max != null ? field.max : 100;
      range.step = field.step != null ? field.step : 1;
      range.value = value == null ? range.min : value;
      range.setAttribute('aria-label', field.label || '数值');
      const unit = field.unit || '';
      const out = el('span', 'slider-row__value', esc(range.value + unit));
      range.addEventListener('input', () => {
        out.textContent = range.value + unit;
        commit(Number(range.value));
      });
      row.appendChild(range);
      row.appendChild(out);
      ctl.appendChild(row);
    } else if (field.type === 'options') {
      const list = value || [];
      const dl = document.createElement('datalist');
      dl.id = 'dl-labels-' + block.id;
      allLabels().forEach((name) => {
        const o = document.createElement('option');
        o.value = name;
        dl.appendChild(o);
      });
      wrap.appendChild(dl);
      list.forEach((item, i) => {
        const row = el('div', 'opt-row');
        const txt = el('input', 'control');
        txt.type = 'text';
        txt.placeholder = '选项文本';
        txt.value = item.text || '';
        txt.addEventListener('input', () => {
          item.text = txt.value;
          patchBlock(block);
        });

        const tgt = el('input', 'control control--mono');
        tgt.type = 'text';
        tgt.placeholder = '标签';
        tgt.value = bareName(item.target);
        tgt.setAttribute('list', 'dl-labels-' + block.id);
        tgt.setAttribute('aria-label', '第 ' + (i + 1) + ' 项的跳转标签');
        tgt.addEventListener('input', () => {
          item.target = tgt.value;
          patchBlock(block);
        });

        const rm = el('button', 'btn-ghost btn-ghost--icon');
        rm.type = 'button';
        rm.setAttribute('aria-label', '删除选项');
        rm.innerHTML = icon('trash-2', 'icon icon--14');
        rm.addEventListener('click', () => {
          list.splice(i, 1);
          commit(list);
          renderInspector();
        });

        row.appendChild(txt);
        row.appendChild(tgt);
        row.appendChild(rm);
        wrap.appendChild(row);
      });

      const add = el('button', 'btn-ghost', icon('plus', 'icon icon--14') + '<span>添加选项</span>');
      add.type = 'button';
      add.addEventListener('click', () => {
        list.push({ text: '', target: '' });
        commit(list);
        renderInspector();
      });
      wrap.appendChild(add);
    }

    if (!stacked) wrap.appendChild(ctl);

    if (field.note) {
      const txt = field.note(block.data || {});
      if (txt) (stacked ? wrap : ctl).appendChild(el('span', 'field__note', esc(txt)));
    }
    return wrap;
  }

  /* Ctrl+B：把选中的文字包成着重注解，再按一次去掉 */
  function bindEmphasisShortcut(control) {
    control.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (String(e.key).toLowerCase() !== 'b') return;
      if (control.selectionStart == null || control.selectionEnd == null || control.selectionStart === control.selectionEnd) return;
      e.preventDefault();
      e.stopPropagation();
      toggleEmphasis(control);
    });
  }

  function toggleEmphasis(control) {
    const start = control.selectionStart;
    const end = control.selectionEnd;
    if (start == null || end == null || start === end) return;
    const selected = control.value.slice(start, end);
    const tokens = selected.match(/\[·\|[^\]\r\n]\]/gu);
    let next;
    if (tokens && tokens.join('') === selected) {
      next = tokens.map((t) => t.slice(3, -1)).join('');
    } else {
      next = Array.from(selected)
        .map((ch) => (/[\s~]/.test(ch) ? ch : '[·|' + ch + ']'))
        .join('');
    }
    if (next === selected) return;
    control.setRangeText(next, start, end, 'end');
    control.selectionStart = start;
    control.selectionEnd = start + next.length;
    control.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* 只重建被改动的那一块，避免输入时整页重绘 */
  function patchBlock(block) {
    const old =
      mainEl.querySelector('[data-block-wrap="' + block.id + '"]') ||
      mainEl.querySelector('[data-block-id="' + block.id + '"]');
    const hit = listOfBlock(block.id);
    if (!old || !hit) return;
    old.replaceWith(blockNode(block, hit.scene, hit.list));
    touch('patch:' + block.id);
    if (typeof renderPreview === 'function') renderPreview({ bulk: false });
    // 多选时右栏是批量标题/字段，不能被单块的标题覆盖
    if (selectedBlocks().length > 1) return;
    const v = viewOf(block);
    const title = inspector.querySelector('.inspector-title');
    if (title) title.textContent = v.speaker ? v.speaker + '：' + v.text : v.text;
    const body = inspector.querySelector('.inspector-body');
    const oldWire = inspector.querySelector('.wire-set');
    const nextWire = wireSet(block);
    if (oldWire) oldWire.remove();
    if (nextWire && body) body.insertBefore(nextWire, body.firstChild);
    const code = inspector.querySelector('.inspector-code');
    if (code) code.textContent = v.code ? v.code.join('\n') : '';
    if (!code && v.code) {
      const fresh = el('pre', 'inspector-code', esc(v.code.join('\n')));
      const head = inspector.querySelector('.inspector-head');
      if (head) head.appendChild(fresh);
    }
  }

  /* ------------------------------------------------------------------ *
   * 立绘选择器：读 graph_bs 的缩略图与表情表
   * ------------------------------------------------------------------ */

  let spriteModal = null;

  function closeSpritePicker() {
    if (!spriteModal) return;
    spriteModal.remove();
    spriteModal = null;
    document.removeEventListener('keydown', onSpriteKey, true);
  }

  function onSpriteKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeSpritePicker();
    }
  }

  function spriteImgTag(cloth, cls) {
    const cl = cls ? ' class="' + cls + '"' : '';
    if (cloth.thumb) return '<img' + cl + ' src="' + esc(cloth.thumb) + '" alt="">';
    if (cloth.entry) return '<img' + cl + ' data-res="' + esc(JSON.stringify(cloth.entry)) + '" alt="">';
    return '<img' + cl + ' alt="">';
  }

  const spriteImageCache = new Map();
  const spriteCompositeCache = new Map();

  function cacheSpriteValue(map, key, value, limit) {
    map.set(key, value);
    while (map.size > limit) map.delete(map.keys().next().value);
  }

  function loadSpriteImage(src) {
    if (!src) return Promise.reject(new Error('no sprite image'));
    if (spriteImageCache.has(src)) return spriteImageCache.get(src);
    const p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    cacheSpriteValue(spriteImageCache, src, p, 8);
    p.catch(() => {
      if (spriteImageCache.get(src) === p) spriteImageCache.delete(src);
    });
    return p;
  }

  function spriteCompositeKey(spec) {
    const body = spec.body || {};
    const sheet = spec.sheet || {};
    const entry = sheet.entry || {};
    return [
      body.path,
      body.offset,
      body.size,
      body.name,
      spec.w,
      spec.h,
      Number(spec.face) || 0,
      entry.path,
      entry.offset,
      entry.size,
      sheet.cellW,
      sheet.cellH,
      sheet.cells,
      sheet.cols,
      sheet.faceX,
      sheet.faceY,
    ].join('|');
  }

  function getSpriteComposite(spec, bodyImg, sheetImg) {
    const key = spriteCompositeKey(spec);
    if (spriteCompositeCache.has(key)) return spriteCompositeCache.get(key);
    const bw = Math.max(1, Math.round(spec.w || bodyImg.naturalWidth));
    const bh = Math.max(1, Math.round(spec.h || bodyImg.naturalHeight));
    const composite = document.createElement('canvas');
    composite.width = bw;
    composite.height = bh;
    const cctx = composite.getContext('2d');
    cctx.drawImage(bodyImg, 0, 0, bw, bh);
    if (sheetImg && spec.sheet) {
      const cols = spec.sheet.cols || 6;
      const cells = spec.sheet.cells || 1;
      const idx = faceIndex(spec.face, cells);
      const sx = (idx % cols) * spec.sheet.cellW;
      const sy = Math.floor(idx / cols) * spec.sheet.cellH;
      cctx.drawImage(
        sheetImg,
        sx,
        sy,
        spec.sheet.cellW,
        spec.sheet.cellH,
        spec.sheet.faceX || 0,
        spec.sheet.faceY || 0,
        spec.sheet.cellW,
        spec.sheet.cellH
      );
    }
    cacheSpriteValue(spriteCompositeCache, key, composite, 8);
    return composite;
  }

  function hydrateSpriteImages(root) {
    if (!window.RES || window.RES.mode() !== 'scan') return Promise.resolve();
    const jobs = [];
    const settle = (img) =>
      new Promise((resolve) => {
        if (!img.isConnected) return resolve();
        if (img.complete) return resolve();
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    root.querySelectorAll('img[data-res]').forEach((img) => {
      jobs.push(
        (async () => {
          const entry = JSON.parse(img.dataset.res);
          const url = await window.RES.thumb(entry, 160);
          if (!url || !img.isConnected) return;
          img.src = url;
          await settle(img);
        })().catch(() => {})
      );
    });
    root.querySelectorAll('img[data-bg],img[data-cg]').forEach((img) => {
      jobs.push(
        (async () => {
          const raw = img.dataset.bg || img.dataset.cg;
          if (!raw) return;
          const entry = JSON.parse(raw);
          const url = await window.RES.thumb(entry, 960);
          if (!url || !img.isConnected) return;
          img.src = url;
          await settle(img);
        })().catch(() => {})
      );
    });
    return Promise.all(jobs);
  }

  function hydrateSpriteCanvases(root) {
    if (!window.RES || window.RES.mode() !== 'scan') return Promise.resolve();
    const jobs = [];
    root.querySelectorAll('canvas[data-sprite]').forEach((canvas) => {
      jobs.push(
        (async () => {
          const spec = JSON.parse(canvas.dataset.sprite || '{}');
          if (!spec.body || !spec.w || !spec.h) return;
          const bodyUrl = await window.RES.thumb(spec.body, spec.w);
          if (!bodyUrl || !canvas.isConnected) return;
          const bodyImg = await loadSpriteImage(bodyUrl);
          let sheetImg = null;
          if (spec.sheet && spec.sheet.entry) {
            const sheetData = await window.RES.sheet(spec.sheet.entry, spec.sheet.cellW * (spec.sheet.cols || 6));
            if (sheetData) {
              if (sheetData.dataUrl) {
                try {
                  sheetImg = await loadSpriteImage(sheetData.dataUrl);
                } catch (_) {
                  sheetImg = null;
                }
              }
              spec.sheet = Object.assign({}, spec.sheet, sheetData);
            }
          }
          if (!canvas.isConnected) return;
          const composite = getSpriteComposite(spec, bodyImg, sheetImg);
          const scale = Math.min(1, 700 / spec.h);
          canvas.width = Math.max(1, Math.round(spec.w * scale));
          canvas.height = Math.max(1, Math.round(spec.h * scale));
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(composite, 0, 0, canvas.width, canvas.height);
        })().catch(() => {})
      );
    });
    return Promise.all(jobs);
  }

  async function hydrateSpriteSheet(root, sheet) {
    if (!sheet || !sheet.entry || !window.RES || window.RES.mode() !== 'scan') return;
    const box = root.querySelector('.spk__faces');
    if (!box) return;
    const data = await window.RES.sheet(sheet.entry, 420);
    if (!data || !box.isConnected) return;
    const DW = 46;
    const scale = DW / data.tw;
    const dh = data.th * scale;
    box.querySelectorAll('.spk-face').forEach((b, i) => {
      if (b.disabled) return;
      const col = i % data.cols;
      const row = Math.floor(i / data.cols);
      b.style.backgroundImage = 'url(' + data.dataUrl + ')';
      b.style.backgroundSize = (data.tw * data.cols * scale).toFixed(1) + 'px ' + (data.th * data.rows * scale).toFixed(1) + 'px';
      b.style.backgroundPosition = '-' + col * DW + 'px -' + (row * dh).toFixed(1) + 'px';
    });
  }

  function openSpritePicker(block, targets) {
    closeSpritePicker();
    const chars = spriteSource().filter((c) => c.cha != null && c.poses.length && c.cloths.length);
    if (!chars.length) return;

    let ch = spriteCharByCha(block.data.cha) || chars[0];
    let pi = ch.poseNos.indexOf(Number(block.data.pose));
    if (pi < 0) pi = 0;
    let ci = ch.clothNos.indexOf(Number(block.data.cloth));
    if (ci < 0) ci = 0;
    let rawFace = Number(block.data.face);
    let face = Number.isFinite(rawFace) ? Math.max(0, Math.trunc(rawFace)) : 0;
    let faceTouched = false;
    let sideSeq = 0;

    const lv = block.data.l == null || block.data.l === '' ? '-1' : String(block.data.l);
    const keyOf = () => (ch.poseNos[pi] == null ? 1 : ch.poseNos[pi]) + '|' + (ch.clothNos[ci] == null ? 0 : ch.clothNos[ci]);
    const bodyOf = () => (ch.bodyVariants && ch.bodyVariants[keyOf()] && ch.bodyVariants[keyOf()][lv]) || ch.bodies[keyOf()] || null;
    const sheetOf = () => (ch.sheetVariants && ch.sheetVariants[keyOf()] && ch.sheetVariants[keyOf()][lv]) || ch.sheets[keyOf()] || null;

    const overlay = el('div', 'modal');
    const scrim = el('div', 'modal__scrim');
    const panel = el('div', 'modal__panel spk');
    overlay.appendChild(scrim);
    overlay.appendChild(panel);

    panel.innerHTML =
      '<div class="spk__head"><b>选择立绘</b>' +
      '<button class="btn-ghost btn-ghost--icon spk__x" type="button" aria-label="关闭">' +
      icon('x', 'icon icon--14') +
      '</button></div>' +
      '<div class="spk__body"><div class="spk__chars"></div><div class="spk__mid"></div><div class="spk__faces-wrap"></div><div class="spk__side"></div></div>' +
      '<div class="spk__foot">' +
      '<button class="btn-ghost spk__cancel" type="button">取消</button>' +
      '<button class="btn-primary spk__ok" type="button">使用</button></div>';

    const charsEl = panel.querySelector('.spk__chars');
    const midEl = panel.querySelector('.spk__mid');
    const facesEl = panel.querySelector('.spk__faces-wrap');
    const sideEl = panel.querySelector('.spk__side');

    const firstBody = (c) => c.bodies[(c.poseNos[0] == null ? 1 : c.poseNos[0]) + '|' + (c.clothNos[0] == null ? 0 : c.clothNos[0])] || null;

    const paintChars = () => {
      charsEl.innerHTML = chars
        .map(
          (c, i) =>
            '<button class="spk-char' + (c === ch ? ' is-on' : '') + '" type="button" data-char="' + i + '">' +
            spriteImgTag(firstBody(c) || {}, '') +
            '<span class="spk-char__name">' + esc(c.name) + '</span></button>'
        )
        .join('');
    };

    const paintMid = () => {
      const poses =
        ch.poses.length > 1
          ? '<div class="spk__label">姿势</div><div class="spk__poses">' +
            ch.poses
              .map(
                (p, i) =>
                  '<button class="spk-pose' + (i === pi ? ' is-on' : '') + '" type="button" data-pose="' + i + '">' + esc(p) + '</button>'
              )
              .join('') +
            '</div>'
          : '';
      const cloths = ch.cloths
        .map((name, i) => {
          const body = ch.bodies[(ch.poseNos[pi] == null ? 1 : ch.poseNos[pi]) + '|' + (ch.clothNos[i] == null ? 0 : ch.clothNos[i])];
          return (
            '<button class="spk-cloth' + (i === ci ? ' is-on' : '') + (body ? '' : ' is-missing') + '" type="button" data-cloth="' + i + '"' +
            (body ? '' : ' disabled') + '>' +
            spriteImgTag(body || {}, '') +
            '<span class="spk-cloth__name">' + esc(name) + '</span>' +
            '<span class="spk-cloth__size">' + (body ? body.w + '×' + body.h : '缺图') + '</span></button>'
          );
        })
        .join('');
      midEl.innerHTML = poses + '<div class="spk__label">衣装</div><div class="spk__cloths">' + cloths + '</div>';
    };

    const paintFaces = () => {
      const s = sheetOf();
      if (!s) {
        facesEl.innerHTML = '<div class="spk__label">表情表</div><p class="note-line">这一组没有表情表</p>';
        return;
      }
      const DW = 46;
      const scale = DW / s.tw;
      const dh = s.th * scale;
      const cells = [];
      for (let i = 0; i < s.cols * s.rows; i++) {
        const col = i % s.cols;
        const row = Math.floor(i / s.cols);
        const on = i === face;
        const empty = i >= s.cells;
        const bgStyle = s.file
          ? 'background-image:url(' + s.file + ');background-size:' +
            (s.tw * s.cols * scale).toFixed(1) + 'px ' + (s.th * s.rows * scale).toFixed(1) + 'px;background-position:-' +
            col * DW + 'px -' + (row * dh).toFixed(1) + 'px'
          : '';
        cells.push(
          '<button class="spk-face' + (on ? ' is-on' : '') + (empty ? ' is-empty' : '') + '" type="button" data-face="' + i + '"' +
            (empty ? ' disabled' : '') +
            ' style="width:' + DW + 'px;height:' + dh.toFixed(1) + 'px;' + bgStyle + '"></button>'
        );
      }
      const note = face >= s.cells ? '<span class="spk__hint">原值 ' + face + ' 未映射</span>' : '';
      facesEl.innerHTML = '<div class="spk__label">表情表 <em>' + s.cells + ' 格</em>' + note + '</div>' + '<div class="spk__faces">' + cells.join('') + '</div>';
    };

    const paintSide = () => {
      const body = bodyOf();
      const sheet = sheetOf();
      const file = body && (body.file || (body.entry && body.entry.path ? body.entry.path.split(/[\\/]/).pop() : ''));
      const seq = ++sideSeq;
      sideEl.innerHTML =
        '<div class="spk__label">预览</div>' +
        '<div class="spk__shot">' + (body ? '<canvas class="spk__canvas" aria-label="立绘预览"></canvas>' : '<span class="spk__empty">缺图</span>') + '</div>' +
        '<div class="spk__meta"><b>' + esc(ch.name) + ' ' + esc(ch.cloths[ci]) + '</b>' +
        '<span>' + (body ? body.w + '×' + body.h + ' 全身' : '这个组合没有立绘') + '</span>' +
        '<span class="spk__file">' + esc(file || '') + '</span></div>';
      if (!body || !window.RES) return;
      const canvas = sideEl.querySelector('.spk__canvas');
      if (!canvas) return;
      const bodyUrl = window.RES.thumb(body.entry, body.w);
      const sheetUrl = sheet ? window.RES.sheet(sheet.entry, sheet.cellW * (sheet.cols || 6)) : Promise.resolve(null);
      Promise.all([bodyUrl, sheetUrl])
        .then(async ([bodyData, sheetData]) => {
          if (seq !== sideSeq || !canvas.isConnected || !bodyData) return;
          const bodyImg = await loadSpriteImage(bodyData);
          const sheetImg = sheetData ? await loadSpriteImage(sheetData.dataUrl) : null;
          if (seq !== sideSeq || !canvas.isConnected) return;
          const bw = body.w || bodyImg.naturalWidth;
          const bh = body.h || bodyImg.naturalHeight;
          const sheetSpec = sheet ? Object.assign({}, sheet, sheetData || {}) : null;
          const composite = getSpriteComposite({ body: body.entry, w: bw, h: bh, face, sheet: sheetSpec }, bodyImg, sheetImg);
          const scale = Math.min(150 / bw, 210 / bh, 1);
          canvas.width = Math.max(1, Math.round(bw * scale));
          canvas.height = Math.max(1, Math.round(bh * scale));
          canvas.style.width = canvas.width + 'px';
          canvas.style.height = canvas.height + 'px';
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(composite, 0, 0, canvas.width, canvas.height);
        })
        .catch(() => {});
    };

    const paintAll = () => {
      paintChars();
      paintMid();
      paintFaces();
      paintSide();
      hydrateSpriteImages(panel);
      hydrateSpriteSheet(panel, sheetOf());
    };

    panel.addEventListener('click', (e) => {
      const cb = e.target.closest('[data-char]');
      if (cb) {
        ch = chars[Number(cb.dataset.char)];
        pi = 0;
        ci = 0;
        face = 0;
        faceTouched = true;
        paintAll();
        return;
      }
      const pb = e.target.closest('[data-pose]');
      if (pb) {
        pi = Number(pb.dataset.pose);
        paintAll();
        return;
      }
      const cl = e.target.closest('[data-cloth]');
      if (cl) {
        ci = Number(cl.dataset.cloth);
        paintAll();
        return;
      }
      const fc = e.target.closest('[data-face]');
      if (fc) {
        face = Number(fc.dataset.face);
        faceTouched = true;
        paintFaces();
        paintSide();
        hydrateSpriteSheet(panel, sheetOf());
      }
    });

    panel.querySelector('.spk__x').addEventListener('click', closeSpritePicker);
    panel.querySelector('.spk__cancel').addEventListener('click', closeSpritePicker);
    scrim.addEventListener('click', closeSpritePicker);
    panel.querySelector('.spk__ok').addEventListener('click', () => {
      const list = targets && targets.length ? targets : [block];
      const apply = () => {
        list.forEach((b) => {
          if (!b.data) b.data = {};
          b.data.cha = ch.cha;
          b.data.pose = ch.poseNos[pi];
          b.data.cloth = ch.clothNos[ci];
          if (faceTouched) b.data.face = face;
          patchBlock(b);
        });
      };
      if (window.HISTORY) window.HISTORY.batch(apply);
      else apply();
      if (window.HISTORY) window.HISTORY.commit('sprite');
      closeSpritePicker();
      renderInspector();
    });

    paintAll();
    document.body.appendChild(overlay);
    hydrateSpriteImages(panel);
    hydrateSpriteSheet(panel, sheetOf());
    spriteModal = overlay;
    document.addEventListener('keydown', onSpriteKey, true);
  }


  /* ------------------------------------------------------------------ *
   * 背景可视化选择器：缩略图网格，不靠编号记图
   * ------------------------------------------------------------------ */

  const bgThumbCache = new Map();
  let bgPickerModal = null;

  function bgPickerRows() {
    const out = [];
    const seen = new Set();
    const add = (id, name, file, entry, swatch) => {
      if (id == null || id === '') return;
      const key = String(id);
      if (seen.has(key)) return;
      seen.add(key);
      const e = entry || (window.WIRING && typeof window.WIRING.bgEntry === 'function' ? window.WIRING.bgEntry(key, '') : null);
      out.push({
        id: key,
        name: name || '背景 ' + key,
        file: file || (e && e.name) || '',
        entry: e,
        swatch: swatch || bgTint(name || ''),
      });
    };
    if (window.MAPPING && typeof window.MAPPING.bgs === 'function') {
      window.MAPPING.bgs().forEach((row) => add(row.no, row.name, row.file, null, bgTint(row.name || '')));
    }
    if (typeof declarations === 'function') {
      [...declarations().bg.values()].forEach((row) => add(row.id, row.name, row.file, null, bgTint(row.name || row.file || '')));
    }
    return out.sort((a, b) => Number(a.id) - Number(b.id));
  }

  function bgEntryByName(name) {
    if (!name || !window.RES || window.RES.mode() !== 'scan') return null;
    return window.RES.entries('graph_bg.bin').find((e) => e.name === name) || null;
  }

  function projectBgDiffs(id) {
    if (typeof CHAPTERS === 'undefined' || !CHAPTERS || id == null || id === '') return [];
    const out = [];
    const seen = new Set();
    CHAPTERS.forEach((ch) =>
      (ch.scenes || []).forEach((sc) =>
        flatten(sc.blocks).forEach((b) => {
          if (b.type !== 'bg' || !b.data || String(b.data.id) !== String(id)) return;
          const diff = b.data.diff;
          if (diff === '' || diff == null || seen.has(String(diff))) return;
          seen.add(String(diff));
          out.push(String(diff));
        })
      )
    );
    return out;
  }

  function bgDiffRows(id) {
    const out = [];
    const seen = new Set();
    const add = (value, label, file, entry) => {
      const key = String(value);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        value: key,
        label,
        file: file || (entry && entry.name) || '',
        entry: entry || null,
        swatch: bgTint(label || file || ''),
      });
    };
    const mapped = window.MAPPING && typeof window.MAPPING.bg === 'function' ? window.MAPPING.bg(id) : null;
    const baseFile = mapped ? mapped.file : '';
    add('', '原图', baseFile, bgEntryByName(baseFile) || (window.WIRING ? window.WIRING.bgEntry(id, '') : null));
    if (mapped && mapped.variants) {
      [...mapped.variants.entries()]
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .forEach(([diff, file]) => add(diff, '差分 ' + diff, file, bgEntryByName(file)));
    }
    projectBgDiffs(id).forEach((diff) => {
      if (mapped && mapped.variants && mapped.variants.has(Number(diff))) return;
      add(diff, '差分 ' + diff, '', null);
    });
    return out;
  }

  function bgThumb(row) {
    if (!row || !row.entry || !window.RES || typeof window.RES.thumb !== 'function') return Promise.resolve(null);
    const key = (row.entry.path || '') + ':' + row.entry.offset + ':' + row.entry.size;
    if (bgThumbCache.has(key)) return bgThumbCache.get(key);
    const p = window.RES.thumb(row.entry, 480).catch(() => null);
    bgThumbCache.set(key, p);
    return p;
  }

  function closeBgPicker() {
    if (!bgPickerModal) return;
    bgPickerModal.remove();
    bgPickerModal = null;
    document.removeEventListener('keydown', onBgPickerKey, true);
  }

  function onBgPickerKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeBgPicker();
    }
  }

  function openBgPicker(opts) {
    closeBgPicker();
    const rows = opts.rows || [];
    let selected = opts.current == null ? '' : String(opts.current);
    let query = '';

    const overlay = el('div', 'modal');
    const scrim = el('div', 'modal__scrim');
    const panel = el('div', 'modal__panel bgpk');
    overlay.appendChild(scrim);
    overlay.appendChild(panel);
    panel.innerHTML =
      '<div class="bgpk__head"><b>选择背景</b><span class="bgpk__sub">' + rows.length + ' 个已接线背景</span>' +
      '<button class="btn-ghost btn-ghost--icon bgpk__x" type="button" aria-label="关闭">' + icon('x', 'icon icon--14') + '</button></div>' +
      '<div class="bgpk__search"><span class="bgpk__search-icon">' + icon('search', 'icon icon--14') + '</span>' +
      '<input class="control bgpk__query" type="search" placeholder="搜索编号或背景名" aria-label="搜索背景"></div>' +
      '<div class="bgpk__grid" role="listbox" aria-label="背景列表"></div>' +
      '<div class="bgpk__foot"><span class="bgpk__selected"></span>' +
      '<button class="btn-ghost bgpk__cancel" type="button">取消</button>' +
      '<button class="btn-primary bgpk__ok" type="button">使用</button></div>';

    const gridEl = panel.querySelector('.bgpk__grid');
    const queryEl = panel.querySelector('.bgpk__query');
    const selectedEl = panel.querySelector('.bgpk__selected');

    const filtered = () => {
      const q = query.trim().toLowerCase();
      if (!q) return rows;
      return rows.filter((r) =>
        [r.id, r.name, r.file].some((v) => String(v || '').toLowerCase().includes(q))
      );
    };

    const syncSelected = () => {
      const row = rows.find((r) => String(r.id) === selected);
      selectedEl.textContent = row ? '已选 ' + row.id + ' · ' + row.name : '未选择背景';
      panel.querySelector('.bgpk__ok').disabled = !row;
    };

    const paint = () => {
      const list = filtered();
      if (!list.length) {
        gridEl.innerHTML = '<p class="bgpk__empty">没有匹配的背景</p>';
        syncSelected();
        return;
      }
      gridEl.innerHTML = list
        .map((r) => {
          const on = String(r.id) === selected;
          return (
            '<button class="bgpk-card' + (on ? ' is-on' : '') + '" type="button" role="option" data-id="' + esc(String(r.id)) + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
            '<span class="bgpk-card__shot" style="background:' + esc(r.swatch) + '">' +
            (r.entry ? '<img data-bg-id="' + esc(String(r.id)) + '" alt="">' : '<span class="bgpk-card__missing">无图</span>') +
            '<span class="bgpk-card__no">' + esc(String(r.id)) + '</span></span>' +
            '<span class="bgpk-card__meta"><b>' + esc(r.name) + '</b><em>' + esc([r.file, r.entry ? r.entry.w + '×' + r.entry.h : ''].filter(Boolean).join(' · ')) + '</em></span>' +
            '</button>'
          );
        })
        .join('');
      list.forEach((r) => {
        if (!r.entry) return;
        bgThumb(r).then((url) => {
          if (!url) return;
          const img = gridEl.querySelector('img[data-bg-id="' + r.id + '"]');
          if (img && img.isConnected) img.src = url;
        });
      });
      syncSelected();
    };

    const select = (id) => {
      selected = String(id);
      gridEl.querySelectorAll('.bgpk-card').forEach((card) => {
        const on = card.dataset.id === selected;
        card.classList.toggle('is-on', on);
        card.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      syncSelected();
    };

    const apply = () => {
      if (!selected) return;
      if (opts.onPick) opts.onPick(selected);
      closeBgPicker();
    };

    panel.addEventListener('click', (e) => {
      const card = e.target.closest('.bgpk-card');
      if (card) select(card.dataset.id);
    });
    panel.addEventListener('dblclick', (e) => {
      const card = e.target.closest('.bgpk-card');
      if (!card) return;
      select(card.dataset.id);
      apply();
    });
    gridEl.addEventListener('keydown', (e) => {
      const card = e.target.closest('.bgpk-card');
      if (!card) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        select(card.dataset.id);
        apply();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const cards = [...gridEl.querySelectorAll('.bgpk-card')];
        const at = cards.indexOf(card);
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const next = cards[Math.max(0, Math.min(cards.length - 1, at + step))];
        if (next) {
          select(next.dataset.id);
          next.focus();
        }
      }
    });
    queryEl.addEventListener('input', () => {
      query = queryEl.value;
      paint();
    });
    panel.querySelector('.bgpk__x').addEventListener('click', closeBgPicker);
    panel.querySelector('.bgpk__cancel').addEventListener('click', closeBgPicker);
    scrim.addEventListener('click', closeBgPicker);
    panel.querySelector('.bgpk__ok').addEventListener('click', apply);

    document.body.appendChild(overlay);
    bgPickerModal = overlay;
    document.addEventListener('keydown', onBgPickerKey, true);
    paint();
    const active = gridEl.querySelector('.bgpk-card.is-on') || gridEl.querySelector('.bgpk-card');
    if (active) active.focus();
  }

  /* ------------------------------------------------------------------ *
   * BGM 选择器：右侧内联列表框，不弹窗，点字段展开/收起
   * ------------------------------------------------------------------ */

  const bgmSourceCache = new Map();
  const bgmDurationCache = new Map();
  let bgmPreviewAudio = null;
  let bgmPreviewNo = null;
  let bgmPreviewHost = null;
  let bgmPreviewToken = 0;

  function padNo(no) {
    return String(no == null ? '' : no).padStart(3, '0');
  }

  function fmtBgmTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0');
  }

  function bgmTrackRows() {
    if (!window.MAPPING || typeof window.MAPPING.has !== 'function' || !window.MAPPING.has()) return [];
    if (typeof window.MAPPING.audios !== 'function') return [];
    return window.MAPPING.audios('bgm')
      .map((row) => ({
        no: Number(row.no),
        name: row.name || '',
        file: row.file || '',
        entry: typeof audioEntry === 'function' ? audioEntry('bgm', row.no) : null,
      }))
      .filter((row) => Number.isFinite(row.no))
      .sort((a, b) => a.no - b.no);
  }

  function bgmSourceUrl(entry) {
    if (!entry) return Promise.resolve(null);
    const key = (entry.path || '') + ':' + entry.offset + ':' + entry.size;
    if (bgmSourceCache.has(key)) return bgmSourceCache.get(key);
    if (!window.shell || !window.shell.loadAudio) return Promise.resolve(null);
    const p = window.shell
      .loadAudio({ file: entry.path, off: entry.offset, size: entry.size })
      .then((res) => {
        if (!res || !res.bytes) return null;
        const mime = res.magic === 'RIFF' ? 'audio/wav' : res.magic === 'ID3' ? 'audio/mpeg' : 'audio/ogg';
        return URL.createObjectURL(new Blob([res.bytes], { type: mime }));
      })
      .catch(() => null);
    bgmSourceCache.set(key, p);
    return p;
  }

  function bgmDuration(track) {
    const key = 'bgm:' + track.no;
    if (bgmDurationCache.has(key)) return bgmDurationCache.get(key);
    const p = bgmSourceUrl(track.entry).then(
      (url) =>
        new Promise((resolve) => {
          if (!url) {
            resolve(null);
            return;
          }
          const audio = new Audio();
          audio.preload = 'metadata';
          const done = (value) => {
            audio.removeAttribute('src');
            resolve(value);
          };
          audio.addEventListener('loadedmetadata', () => done(Number.isFinite(audio.duration) ? audio.duration : null), { once: true });
          audio.addEventListener('error', () => done(null), { once: true });
          audio.src = url;
        })
    );
    bgmDurationCache.set(key, p);
    return p;
  }

  function syncBgmPreviewButtons() {
    if (!bgmPreviewHost) return;
    bgmPreviewHost.querySelectorAll('[data-play]').forEach((btn) => {
      const on = bgmPreviewNo != null && Number(btn.dataset.play) === bgmPreviewNo && bgmPreviewAudio && !bgmPreviewAudio.paused;
      btn.innerHTML = icon(on ? 'pause' : 'play', 'icon icon--13');
      btn.setAttribute('aria-label', on ? '暂停试听' : '试听');
      const row = btn.closest('.bgmk__row');
      if (row) row.classList.toggle('is-playing', !!on);
    });
  }

  function stopBgmPreview() {
    bgmPreviewToken += 1;
    if (bgmPreviewAudio) {
      try {
        bgmPreviewAudio.pause();
        bgmPreviewAudio.src = '';
      } catch (_) {}
      bgmPreviewAudio = null;
    }
    bgmPreviewNo = null;
    syncBgmPreviewButtons();
    bgmPreviewHost = null;
  }

  function closeBgmPanel() {
    document.querySelectorAll('.bgm-panel').forEach((panel) => {
      if (panel.__cleanup) panel.__cleanup();
      panel.__cleanup = null;
      panel.hidden = true;
    });
    document.querySelectorAll('.bgm-pick.is-open').forEach((btn) => {
      btn.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function buildBgmPanel(panel, opts) {
    if (panel.__cleanup) panel.__cleanup();
    const tracks = opts.tracks || [];
    let selectedNo = opts.current == null ? null : Number(opts.current);
    let query = '';
    let durationObserver = null;

    panel.innerHTML =
      '<div class="bgm-panel__search"><span class="bgm-panel__search-icon">' + icon('search', 'icon icon--13') + '</span>' +
      '<input class="control bgm-panel__query" type="search" placeholder="搜索曲名、编号或文件名" aria-label="搜索 BGM"></div>' +
      '<div class="bgm-panel__list" role="listbox" aria-label="BGM 列表"></div>' +
      '<div class="bgm-panel__foot"><span class="bgmk__selected"></span>' +
      '<button class="btn-ghost bgm-panel__cancel" type="button">取消</button>' +
      '<button class="btn-primary bgm-panel__ok" type="button">使用</button></div>';

    const listEl = panel.querySelector('.bgm-panel__list');
    const queryEl = panel.querySelector('.bgm-panel__query');
    const selectedEl = panel.querySelector('.bgmk__selected');

    const cleanup = () => {
      if (durationObserver) durationObserver.disconnect();
      stopBgmPreview();
    };
    panel.__cleanup = cleanup;

    const showDuration = (no) => {
      const t = tracks.find((x) => x.no === Number(no));
      if (!t) return;
      bgmDuration(t).then((sec) => {
        const cell = panel.querySelector('[data-time="' + t.no + '"]');
        if (cell && cell.isConnected) cell.textContent = fmtBgmTime(sec);
      });
    };

    const syncSelected = () => {
      const t = tracks.find((x) => x.no === selectedNo);
      selectedEl.textContent = t ? 'BGM ' + padNo(t.no) + ' · ' + (t.name || t.file || '') : '未选择曲目';
      panel.querySelector('.bgm-panel__ok').disabled = !t;
    };

    const selectTrack = (no) => {
      selectedNo = Number(no);
      listEl.querySelectorAll('.bgmk__row').forEach((row) => {
        const on = Number(row.dataset.no) === selectedNo;
        row.classList.toggle('is-selected', on);
        row.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      syncSelected();
    };

    const filtered = () => {
      const q = query.trim().toLowerCase();
      if (!q) return tracks;
      return tracks.filter((t) =>
        [padNo(t.no), String(t.no), t.name, t.file].some((v) => String(v || '').toLowerCase().includes(q))
      );
    };

    const paintList = () => {
      const rows = filtered();
      if (!rows.length) {
        listEl.innerHTML = '<p class="bgmk__empty">没有匹配的曲目</p>';
        syncSelected();
        return;
      }
      listEl.innerHTML = rows
        .map((t) => {
          const on = selectedNo != null && t.no === selectedNo;
          return (
            '<div class="bgmk__row' + (on ? ' is-selected' : '') + '" role="option" tabindex="0" data-no="' + t.no + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
            '<span class="bgmk__no">' + esc(padNo(t.no)) + '</span>' +
            '<span class="bgmk__main"><b>' + esc(t.name || 'BGM ' + padNo(t.no)) + '</b><em>' + esc(t.file || '') + '</em></span>' +
            '<span class="bgmk__time" data-time="' + t.no + '">--:--</span>' +
            '<button class="bgmk__play" type="button" data-play="' + t.no + '" aria-label="试听"' + (t.entry ? '' : ' disabled') + '>' +
            icon('play', 'icon icon--13') + '</button>' +
            '</div>'
          );
        })
        .join('');
      if (durationObserver) durationObserver.disconnect();
      const rowEls = [...listEl.querySelectorAll('.bgmk__row')];
      if ('IntersectionObserver' in window) {
        durationObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              durationObserver.unobserve(entry.target);
              showDuration(entry.target.dataset.no);
            });
          },
          { root: listEl, rootMargin: '40px 0px' }
        );
        rowEls.forEach((row) => durationObserver.observe(row));
      } else {
        rows.forEach((t) => showDuration(t.no));
      }
      syncSelected();
      syncBgmPreviewButtons();
    };

    const togglePreview = (t) => {
      if (!t || !t.entry) return;
      if (bgmPreviewHost && bgmPreviewNo === t.no && bgmPreviewAudio) {
        if (bgmPreviewAudio.paused) bgmPreviewAudio.play().catch(() => {});
        else bgmPreviewAudio.pause();
        window.setTimeout(syncBgmPreviewButtons, 0);
        return;
      }
      stopBgmPreview();
      bgmPreviewHost = panel;
      const token = ++bgmPreviewToken;
      bgmSourceUrl(t.entry).then((url) => {
        if (!url || token !== bgmPreviewToken || !panel.isConnected || panel.hidden) return;
        const audio = new Audio(url);
        bgmPreviewAudio = audio;
        bgmPreviewNo = t.no;
        audio.addEventListener('play', syncBgmPreviewButtons);
        audio.addEventListener('pause', syncBgmPreviewButtons);
        audio.addEventListener(
          'ended',
          () => {
            if (bgmPreviewAudio === audio) stopBgmPreview();
          },
          { once: true }
        );
        audio.play().catch(() => {
          if (bgmPreviewAudio === audio) stopBgmPreview();
        });
      });
    };

    const applyBgm = () => {
      const t = tracks.find((x) => x.no === selectedNo);
      if (!t) return;
      if (opts.onPick) opts.onPick(t.no);
      closeBgmPanel();
    };

    panel.addEventListener('click', (e) => {
      const play = e.target.closest('[data-play]');
      if (play) {
        e.preventDefault();
        e.stopPropagation();
        togglePreview(tracks.find((x) => x.no === Number(play.dataset.play)));
        return;
      }
      const row = e.target.closest('.bgmk__row');
      if (row) selectTrack(row.dataset.no);
    });

    panel.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-play]')) return;
      const row = e.target.closest('.bgmk__row');
      if (!row) return;
      selectTrack(row.dataset.no);
      applyBgm();
    });

    panel.addEventListener('keydown', (e) => {
      const row = e.target.closest('.bgmk__row');
      if (!row) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        selectTrack(row.dataset.no);
        applyBgm();
      } else if (e.key === ' ') {
        e.preventDefault();
        selectTrack(row.dataset.no);
        togglePreview(tracks.find((x) => x.no === Number(row.dataset.no)));
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const rows = [...listEl.querySelectorAll('.bgmk__row')];
        const at = rows.indexOf(row);
        const next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) {
          selectTrack(next.dataset.no);
          next.focus();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeBgmPanel();
      }
    });

    queryEl.addEventListener('input', () => {
      query = queryEl.value;
      paintList();
    });
    panel.querySelector('.bgm-panel__cancel').addEventListener('click', closeBgmPanel);
    panel.querySelector('.bgm-panel__ok').addEventListener('click', applyBgm);

    paintList();
    const active = listEl.querySelector('.bgmk__row.is-selected') || listEl.querySelector('.bgmk__row');
    if (active) active.focus();
  }
