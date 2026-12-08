/* Nexus 2.0 — a real spreadsheet, not a form.
   Letters across the top, numbers down the side, one boxed cell. Type to overwrite, F2 or double
   click to edit in place, arrows / Tab / Enter to move, Shift or a drag for a range, Ctrl+C and
   Ctrl+V straight to and from Excel, the corner square to drag values down, Delete to clear,
   Ctrl+D copies the cell above, Ctrl+Z undoes, and every column header has Excel's filter and sort.
   A date column takes only a date and shows DD/MM/YYYY; a number column takes only a number.
   There is no Save button: a cell saves the moment it is left. */
'use strict';

const SH_COLS = n => { let s = ''; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const shEsc = v => esc(v == null ? '' : String(v));
// stored as 2026-12-20, shown and typed as 20/12/2026
const shDisp = iso => /^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : String(iso || '');
function shDate(s) {
  s = String(s || '').trim(); if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3], mo = +m[2], d = +m[1];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  const d = new Date(s); return isNaN(d) ? null : ymdOf(d);
}

function sheetGrid(host, o) {
  // o: { cols:[{key,label,w,ro,type,num,fmt(row),cls(row),list}], rows:[], blank(), onEdit(row,key,val), onDirty(), minRows }
  const cols = o.cols, minRows = o.minRows || 40;
  let rows = o.rows;
  let filters = {}, sortC = null, sortDir = 0;
  let view = [];
  let cur = { r: 0, c: cols.findIndex(x => !x.ro) }, anchor; if (cur.c < 0) cur.c = 0; anchor = { r: 0, c: cur.c };
  let editing = null, drawing = false;
  const undoStack = [];

  const isBlankRow = row => cols.every(c => c.ro || row[c.key] == null || String(row[c.key]).trim() === '');
  const pick = (row, col) => { let v = col.key != null ? row[col.key] : null; if ((v == null || String(v) === '') && col.fmt) v = col.fmt(row); return v; };
  const disp = (row, c) => { const col = cols[c]; let v = pick(row, col); if (v == null) v = ''; return col.type === 'date' ? shDisp(v) : String(v); };
  const raw = (row, c) => { const v = pick(row, cols[c]); return v == null ? '' : v; };

  function buildView() {
    let idx = rows.map((_, i) => i);
    const fcs = Object.keys(filters).map(Number);
    if (fcs.length) idx = idx.filter(i => isBlankRow(rows[i]) || fcs.every(c => filters[c].has(disp(rows[i], c))));
    if (sortC != null && sortDir) {
      const col = cols[sortC];
      const data = idx.filter(i => !isBlankRow(rows[i])), blanks = idx.filter(i => isBlankRow(rows[i]));
      const key = i => { const v = raw(rows[i], sortC); return col.num || col.type === 'number' ? num(v) : String(v); };
      data.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a - b) * sortDir; });
      idx = data.concat(blanks);
    }
    view = idx;
  }
  const R = vi => { while (view.length <= vi) { rows.push(o.blank()); view.push(rows.length - 1); } return rows[view[vi]]; };
  const pad = () => { while (view.length < minRows || view.length <= cur.r + 1) R(view.length); };
  const cellVal = (vi, c) => vi < view.length ? disp(rows[view[vi]], c) : '';
  const inSel = (r, c) => r >= Math.min(cur.r, anchor.r) && r <= Math.max(cur.r, anchor.r) && c >= Math.min(cur.c, anchor.c) && c <= Math.max(cur.c, anchor.c);

  function draw() {
    drawing = true; buildView(); pad();
    const had = host.contains(document.activeElement);
    let h = '<div class="sh-wrap" tabindex="0"><table class="sh"><thead><tr><th class="sh-corner"></th>' +
      cols.map((c, i) => '<th class="sh-let" data-c="' + i + '" style="width:' + (c.w || 110) + 'px">' + SH_COLS(i) + '<span class="sh-grip" data-grip="' + i + '"></span></th>').join('') + '</tr>' +
      '<tr><th class="sh-num">1</th>' + cols.map((c, i) => '<th class="sh-head' + (c.ro ? ' ro' : '') + '">' + shEsc(c.label) +
        '<span class="sh-fbtn' + (filters[i] || sortC === i ? ' on' : '') + '" data-fc="' + i + '" title="Filter / sort">▾</span></th>').join('') + '</tr></thead><tbody>';
    view.forEach((ri, r) => {
      const row = rows[ri];
      h += '<tr><th data-vr="' + r + '" class="sh-num' + (r >= Math.min(cur.r, anchor.r) && r <= Math.max(cur.r, anchor.r) ? ' on' : '') + '">' + (ri + 2) + '</th>' +
        cols.map((c, i) => {
          const sel = inSel(r, i), act = r === cur.r && i === cur.c;
          return '<td data-r="' + r + '" data-c="' + i + '" class="' + (c.btn ? 'sh-btnc ' : '') + (c.ro || (c.roIf && c.roIf(row)) ? 'ro' : '') + (sel ? ' sel' : '') + (act ? ' act' : '') + (c.num || c.type === 'number' ? ' num' : '') + (c.cls ? ' ' + c.cls(row) : '') + '">' +
            shEsc(disp(row, i)) + (act ? '<span class="sh-fill"></span>' : '') + '</td>';
        }).join('') + '</tr>';
    });
    h += '</tbody></table></div>';
    host.innerHTML = h;
    const wrap = host.firstElementChild;
    const td = wrap.querySelector('td.act'); if (td) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (had) wrap.focus({ preventScroll: true });
    drawing = false;
    return wrap;
  }

  function edgeMove(dr, dc, keep) {
    commit();
    const maxR = view.length - 1, maxC = cols.length - 1;
    const filled = (r, c) => String(cellVal(r, c)).trim() !== '';
    let r = cur.r, c = cur.c;
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr <= maxR && nc >= 0 && nc <= maxC && filled(r, c) && filled(nr, nc)) {
      while (true) { const r2 = r + dr, c2 = c + dc; if (r2 < 0 || r2 > maxR || c2 < 0 || c2 > maxC || !filled(r2, c2)) break; r = r2; c = c2; }
    } else {
      let r2 = nr, c2 = nc, found = false;
      while (r2 >= 0 && r2 <= maxR && c2 >= 0 && c2 <= maxC) { if (filled(r2, c2)) { r = r2; c = c2; found = true; break; } r2 += dr; c2 += dc; }
      if (!found) { if (dr) r = dr > 0 ? maxR : 0; if (dc) c = dc > 0 ? maxC : 0; }
    }
    cur = { r, c }; if (!keep) anchor = { r, c };
    draw();
  }
  function move(dr, dc, keep) {
    commit();
    cur = { r: Math.max(0, cur.r + dr), c: Math.max(0, Math.min(cols.length - 1, cur.c + dc)) };
    if (!keep) anchor = { r: cur.r, c: cur.c };
    draw();
  }
  function setVal(vi, c, v) {
    if (o.locked) return false;
    const col = cols[c]; if (col.ro) return false;
    if (col.roIf && vi < view.length && col.roIf(rows[view[vi]])) return false;
    const row = R(vi); const was = row[col.key];
    let val;
    if (col.type === 'date') { val = shDate(v); if (val == null) { flash(col.label + ' mein sirf date aayegi, jaise 20/12/2026.', 'err'); return false; } }
    else if (col.type === 'number') { const t = String(v).trim().replace(/,/g, ''); if (t !== '' && !isFinite(+t)) { flash(col.label + ' mein sirf number aayega.', 'err'); return false; } val = t === '' ? '' : +t; }
    else val = String(v).trim();
    if (col.choices && val !== '') {
      const L = typeof col.choices === 'function' ? col.choices() : col.choices;
      const hit = L.find(x => String(x).toLowerCase() === val.toLowerCase());
      if (hit == null) { flash(esc(col.label) + ' mein sirf ye chalega: ' + L.map(esc).join(', '), 'err'); return false; }
      val = hit;
    }
    if (String(was == null ? '' : was) === String(val)) return false;
    undoStack.push({ row, key: col.key, old: was == null ? '' : was }); if (undoStack.length > 300) undoStack.shift();
    row[col.key] = val; if (o.onEdit) o.onEdit(row, col.key, val, vi);
    return true;
  }
  function startEdit(seed) {
    if (o.locked) { flash(o.locked, 'err'); return; }
    const col = cols[cur.c]; if (col.ro) return;
    if (col.roIf && cur.r < view.length && col.roIf(rows[view[cur.r]])) { if (col.roMsg) flash(col.roMsg, 'err'); return; }
    const td = host.querySelector('td.act'); if (!td) return;
    const v = seed == null ? String(cellVal(cur.r, cur.c)) : seed;
    let list = col.list;
    if (!list && col.choices) {
      list = 'shdl_' + cur.c; let dl = document.getElementById(list);
      if (!dl) { dl = document.createElement('datalist'); dl.id = list; document.body.appendChild(dl); }
      dl.innerHTML = (typeof col.choices === 'function' ? col.choices() : col.choices).map(x => '<option value="' + shEsc(x) + '">').join('');
    }
    td.innerHTML = '<input class="sh-ed"' + (list ? ' list="' + list + '"' : '') + ' value="' + shEsc(v) + '">';
    const inp = td.firstElementChild; inp.focus();
    if (seed == null) inp.select(); else if (inp.setSelectionRange) try { inp.setSelectionRange(v.length, v.length); } catch (e) {}
    editing = { r: cur.r, c: cur.c, inp };
  }
  function commit() {
    if (!editing) return; const e = editing; editing = null;
    if (setVal(e.r, e.c, e.inp.value) && o.onDirty) o.onDirty();
  }
  function clearSel() {
    if (o.locked) { flash(o.locked, 'err'); return; }
    let n = 0;
    for (let r = Math.min(cur.r, anchor.r); r <= Math.max(cur.r, anchor.r); r++)
      for (let c = Math.min(cur.c, anchor.c); c <= Math.max(cur.c, anchor.c); c++) if (setVal(r, c, '')) n++;
    if (n && o.onDirty) o.onDirty();
    draw();
  }
  function selText() {
    const out = [];
    for (let r = Math.min(cur.r, anchor.r); r <= Math.max(cur.r, anchor.r); r++) {
      const line = [];
      for (let c = Math.min(cur.c, anchor.c); c <= Math.max(cur.c, anchor.c); c++) line.push(cellVal(r, c));
      out.push(line.join('\t'));
    }
    return out.join('\n');
  }
  function pasteText(txt) {
    if (o.locked) { flash(o.locked, 'err'); return; }
    const block = String(txt).replace(/\r/g, '').split('\n'); if (block.length && block[block.length - 1] === '') block.pop();
    let n = 0;
    block.forEach((ln, dr) => ln.split('\t').forEach((v, dc) => { if (cur.c + dc < cols.length && setVal(cur.r + dr, cur.c + dc, v)) n++; }));
    anchor = { r: cur.r, c: cur.c };
    cur = { r: cur.r + block.length - 1, c: Math.min(cols.length - 1, cur.c + (block[0] || '').split('\t').length - 1) };
    if (n && o.onDirty) o.onDirty();
    draw(); flash(block.length + ' row(s) pasted.');
  }
  function fillDown(toR) {
    const c0 = Math.min(cur.c, anchor.c), c1 = Math.max(cur.c, anchor.c);
    const top = Math.min(cur.r, anchor.r), src = Math.max(cur.r, anchor.r), span = src - top + 1;
    let n = 0;   // the block that was picked repeats downwards, the way Excel fills
    for (let r = src + 1; r <= toR; r++) for (let c = c0; c <= c1; c++) if (setVal(r, c, cellVal(top + ((r - src - 1) % span), c))) n++;
    if (n && o.onDirty) o.onDirty();
    cur = { r: toR, c: c1 }; anchor = { r: top, c: c0 }; draw();
  }

  /* ---- Excel's header filter ---- */
  function openFilter(c, thEl) {
    closeFilter();
    const vals = Array.from(new Set(rows.filter(r => !isBlankRow(r)).map(r => disp(r, c)))).sort();
    const sel = filters[c];
    const pop = document.createElement('div'); pop.className = 'sh-pop'; pop.id = 'shPop';
    pop.innerHTML = '<a data-s="az">Sort chhota → bada</a><a data-s="za">Sort bada → chhota</a><div class="sh-pop-sep"></div>' +
      '<input class="sh-pop-q" placeholder="Search…">' +
      '<label class="sh-pop-all"><input type="checkbox" data-all' + (!sel ? ' checked' : '') + '> (Select all)</label>' +
      '<div class="sh-pop-l">' + vals.slice(0, 400).map(v => '<label><input type="checkbox" data-v="' + shEsc(v) + '"' + (!sel || sel.has(v) ? ' checked' : '') + '> ' + (v === '' ? '<i>(Blanks)</i>' : shEsc(v)) + '</label>').join('') + '</div>' +
      '<div class="sh-pop-f"><button class="btn sm" data-s="clear">Clear</button><span class="grow"></span><button class="btn sm primary" data-s="ok">OK</button></div>';
    document.body.appendChild(pop);
    const rc = thEl.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - 270)) + 'px';
    pop.style.top = Math.min(rc.bottom + 2, window.innerHeight - 340) + 'px';
    pop.addEventListener('click', ev => {
      const t = ev.target; const s = t.dataset ? t.dataset.s : '';
      if (t.hasAttribute && t.hasAttribute('data-all')) { pop.querySelectorAll('.sh-pop-l input').forEach(i => { i.checked = t.checked; }); return; }
      if (s === 'az' || s === 'za') { sortC = c; sortDir = s === 'az' ? 1 : -1; closeFilter(); draw(); }
      else if (s === 'clear') { delete filters[c]; if (sortC === c) { sortC = null; sortDir = 0; } closeFilter(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); }
      else if (s === 'ok') {
        const on = new Set(Array.from(pop.querySelectorAll('.sh-pop-l input')).filter(i => i.checked).map(i => i.dataset.v));
        if (on.size >= vals.length) delete filters[c]; else filters[c] = on;
        closeFilter(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw();
      }
    });
    const q = pop.querySelector('.sh-pop-q');
    q.addEventListener('input', () => { const t = norm(q.value); pop.querySelectorAll('.sh-pop-l label').forEach(l => { l.style.display = !t || norm(l.textContent).includes(t) ? '' : 'none'; }); });
    q.focus();
    setTimeout(() => document.addEventListener('mousedown', shOutside), 0);
  }

  const wrap = draw();
  host.addEventListener('mousedown', ev => {
    const btd = ev.target.closest('td[data-r]');
    if (btd && cols[+btd.dataset.c] && cols[+btd.dataset.c].btn) { ev.preventDefault(); commit(); const col = cols[+btd.dataset.c]; if (col.onClick) col.onClick(rows[view[+btd.dataset.r]], +btd.dataset.r); return; }
    const fb = ev.target.closest('.sh-fbtn');
    if (fb) { ev.preventDefault(); ev.stopPropagation(); openFilter(+fb.dataset.fc, fb.closest('th')); return; }
    const grip = ev.target.closest('[data-grip]');
    if (grip) { shResize(ev, host, cols, +grip.dataset.grip, draw); return; }
    const focusWrap = () => { const w = host.querySelector('.sh-wrap'); if (w) w.focus({ preventScroll: true }); };
    const rn = ev.target.closest('th[data-vr]');
    if (rn) {   // the row number takes the whole row; dragging down takes more rows
      ev.preventDefault(); commit();
      const r0 = +rn.dataset.vr; anchor = { r: r0, c: 0 }; cur = { r: r0, c: cols.length - 1 }; draw(); focusWrap();
      const over = e2 => { const t = e2.target.closest('th[data-vr]'); if (t) { cur = { r: +t.dataset.vr, c: cols.length - 1 }; anchor = { r: r0, c: 0 }; draw(); } };
      const up = () => { document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', over); document.addEventListener('mouseup', up); return;
    }
    const cl = ev.target.closest('th.sh-let');
    if (cl) {   // the letter takes the whole column; dragging sideways takes more columns
      ev.preventDefault(); commit();
      const c0 = +cl.dataset.c; anchor = { r: 0, c: c0 }; cur = { r: view.length - 1, c: c0 }; draw(); focusWrap();
      const over = e2 => { const t = e2.target.closest('th.sh-let'); if (t) { cur = { r: view.length - 1, c: +t.dataset.c }; anchor = { r: 0, c: c0 }; draw(); } };
      const up = () => { document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', over); document.addEventListener('mouseup', up); return;
    }
    if (ev.target.closest('th.sh-corner')) { ev.preventDefault(); commit(); anchor = { r: 0, c: 0 }; cur = { r: view.length - 1, c: cols.length - 1 }; draw(); focusWrap(); return; }
    if (ev.target.classList.contains('sh-fill')) {
      ev.preventDefault();
      const srcR = Math.max(cur.r, anchor.r);
      const over = e2 => { const t = e2.target.closest('td[data-r]'); if (t) { const hi = +t.dataset.r; host.querySelectorAll('td.fillto').forEach(x => x.classList.remove('fillto')); if (hi > srcR) for (let r = srcR + 1; r <= hi; r++) for (let c = Math.min(cur.c, anchor.c); c <= Math.max(cur.c, anchor.c); c++) { const el = host.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]'); if (el) el.classList.add('fillto'); } } };
      const up = e2 => { document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up);
        const t = e2.target.closest('td[data-r]'); if (t && +t.dataset.r > srcR) fillDown(+t.dataset.r); };
      document.addEventListener('mousemove', over); document.addEventListener('mouseup', up); return;
    }
    const td = ev.target.closest('td[data-r]'); if (!td) return;
    if (ev.target.classList.contains('sh-ed')) return;
    ev.preventDefault(); commit();
    const w = host.querySelector('.sh-wrap'); if (w) w.focus({ preventScroll: true });
    const r = +td.dataset.r, c = +td.dataset.c;
    cur = { r, c }; if (!ev.shiftKey) anchor = { r, c };
    draw();
    if (!ev.shiftKey) {
      const over = e2 => { const t = e2.target.closest('td[data-r]'); if (t) { cur = { r: +t.dataset.r, c: +t.dataset.c }; draw(); } };
      const up = () => { document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', over); document.addEventListener('mouseup', up);
    }
  });
  host.addEventListener('dblclick', ev => { if (ev.target.closest('td[data-r]')) startEdit(); });
  host.addEventListener('keydown', ev => {
    if (editing) {
      if (ev.key === 'Escape') { editing = null; draw(); ev.preventDefault(); return; }
      if (ev.key === 'Enter') { ev.preventDefault(); move(1, 0); return; }
      if (ev.key === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1); return; }
      return;
    }
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    if (mod && k.toLowerCase() === 'z') { ev.preventDefault(); const u = undoStack.pop(); if (u) { u.row[u.key] = u.old; if (o.onEdit) o.onEdit(u.row, u.key, u.old, -1); if (o.onDirty) o.onDirty(); draw(); } return; }
    if (mod && k.toLowerCase() === 'd') { ev.preventDefault(); if (cur.r > 0 && setVal(cur.r, cur.c, cellVal(cur.r - 1, cur.c))) { if (o.onDirty) o.onDirty(); } draw(); return; }
    if (mod && k.toLowerCase() === 'a') { ev.preventDefault(); anchor = { r: 0, c: 0 }; cur = { r: view.length - 1, c: cols.length - 1 }; draw(); return; }
    if (mod && k === 'Home') { ev.preventDefault(); cur = { r: 0, c: 0 }; anchor = { r: 0, c: 0 }; draw(); return; }
    if (mod && ev.shiftKey && k.toLowerCase() === 'l') { ev.preventDefault(); filters = {}; sortC = null; sortDir = 0; closeFilter(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); flash('Saare filter aur sort hat gaye.'); return; }
    if (k === 'ArrowDown') { ev.preventDefault(); (mod ? edgeMove : move)(1, 0, ev.shiftKey); return; }
    if (k === 'ArrowUp') { ev.preventDefault(); (mod ? edgeMove : move)(-1, 0, ev.shiftKey); return; }
    if (k === 'ArrowLeft') { ev.preventDefault(); (mod ? edgeMove : move)(0, -1, ev.shiftKey); return; }
    if (k === 'ArrowRight') { ev.preventDefault(); (mod ? edgeMove : move)(0, 1, ev.shiftKey); return; }
    if (k === 'PageDown') { ev.preventDefault(); move(20, 0, ev.shiftKey); return; }
    if (k === 'PageUp') { ev.preventDefault(); move(-20, 0, ev.shiftKey); return; }
    if (k === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1); return; }
    if (k === 'Enter') { ev.preventDefault(); move(ev.shiftKey ? -1 : 1, 0); return; }
    if (k === 'F2') { ev.preventDefault(); startEdit(String(cellVal(cur.r, cur.c))); return; }
    if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); clearSel(); return; }
    if (k === 'Home') { ev.preventDefault(); cur = { r: cur.r, c: 0 }; anchor = { r: cur.r, c: 0 }; draw(); return; }
    if (k.length === 1 && !mod && !ev.altKey) { ev.preventDefault(); startEdit(k); return; }
  });
  host.addEventListener('copy', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); });
  host.addEventListener('cut', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); clearSel(); });
  host.addEventListener('paste', ev => { if (editing) return; const t = ev.clipboardData ? ev.clipboardData.getData('text') : ''; if (t === '') return; ev.preventDefault(); pasteText(t); });
  host.addEventListener('focusout', ev => { if (drawing || !editing) return; if (ev.target.classList && ev.target.classList.contains('sh-ed')) { commit(); draw(); } });
  return { redraw: draw, rows: () => rows };
}
function closeFilter() { const p = document.getElementById('shPop'); if (p) p.remove(); document.removeEventListener('mousedown', shOutside); }
function shOutside(ev) { if (!ev.target.closest('#shPop')) closeFilter(); }
function shResize(ev, host, cols, i, draw) {
  ev.preventDefault(); const x0 = ev.clientX, w0 = cols[i].w || 110;
  const mv = e => { cols[i].w = Math.max(44, w0 + (e.clientX - x0)); const th = host.querySelector('th.sh-let[data-c="' + i + '"]'); if (th) th.style.width = cols[i].w + 'px'; };
  const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); draw(); };
  document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
}
