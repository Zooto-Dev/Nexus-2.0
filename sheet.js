/* Nexus 2.0 — a real spreadsheet, not a form.
   Column letters across the top, row numbers down the side, one selected cell with a box round it,
   type to overwrite, F2 or double click to edit in place, arrows and Tab and Enter to move,
   Shift with arrows or a drag to take a range, Ctrl+C and Ctrl+V to move blocks in and out of Excel,
   the little square at the corner of the selection to drag a value down, Delete to clear,
   Ctrl+D to copy the cell above, and no Save button because it saves as you leave a cell. */
'use strict';

const SH_COLS = n => { let s = ''; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const shEsc = v => esc(v == null ? '' : String(v));

function sheetGrid(host, o) {
  // o: { cols:[{key,label,w,ro,type,fmt(row),list}], rows:[], blank(), onEdit(row,key,val), onBlank(row), minRows, onDirty() }
  const cols = o.cols, minRows = o.minRows || 40;
  let rows = o.rows;
  let cur = { r: 0, c: cols.findIndex(x => !x.ro) }; if (cur.c < 0) cur.c = 0;
  let anchor = { r: cur.r, c: cur.c };
  let editing = null, fillFrom = null, drawing = false;

  const pad = () => { while (rows.length < minRows) rows.push(o.blank()); };
  const cellVal = (r, c) => { const col = cols[c], row = rows[r]; if (!row) return ''; return col.fmt ? (col.fmt(row) == null ? '' : col.fmt(row)) : (row[col.key] == null ? '' : row[col.key]); };
  const inSel = (r, c) => r >= Math.min(cur.r, anchor.r) && r <= Math.max(cur.r, anchor.r) && c >= Math.min(cur.c, anchor.c) && c <= Math.max(cur.c, anchor.c);

  function draw() {
    pad(); drawing = true;
    const had = host.contains(document.activeElement);
    let h = '<div class="sh-wrap" tabindex="0"><table class="sh"><thead><tr><th class="sh-corner"></th>' +
      cols.map((c, i) => '<th class="sh-let" data-c="' + i + '" style="width:' + (c.w || 110) + 'px">' + SH_COLS(i) + '<span class="sh-grip" data-grip="' + i + '"></span></th>').join('') + '</tr>' +
      '<tr><th class="sh-num">1</th>' + cols.map(c => '<th class="sh-head' + (c.ro ? ' ro' : '') + '">' + shEsc(c.label) + '</th>').join('') + '</tr></thead><tbody>';
    rows.forEach((row, r) => {
      h += '<tr><th class="sh-num' + (r >= Math.min(cur.r, anchor.r) && r <= Math.max(cur.r, anchor.r) ? ' on' : '') + '">' + (r + 2) + '</th>' +
        cols.map((c, i) => {
          const sel = inSel(r, i), act = r === cur.r && i === cur.c;
          return '<td data-r="' + r + '" data-c="' + i + '" class="' + (c.ro ? 'ro' : '') + (sel ? ' sel' : '') + (act ? ' act' : '') + (c.num ? ' num' : '') + (c.cls ? ' ' + c.cls(row) : '') + '">' +
            shEsc(cellVal(r, i)) + (act ? '<span class="sh-fill"></span>' : '') + '</td>';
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

  function move(dr, dc, keep) {
    commit();
    cur = { r: Math.max(0, Math.min(rows.length - 1, cur.r + dr)), c: Math.max(0, Math.min(cols.length - 1, cur.c + dc)) };
    if (cur.r >= rows.length - 2) pad();
    if (!keep) anchor = { r: cur.r, c: cur.c };
    draw();
  }
  function setVal(r, c, v) {
    const col = cols[c]; if (col.ro) return false;
    while (rows.length <= r) rows.push(o.blank());
    const row = rows[r]; const was = row[col.key];
    const val = col.type === 'number' ? (String(v).trim() === '' ? '' : num(String(v).replace(/,/g, ''))) : col.type === 'date' ? shDate(v) : String(v).trim();
    if (String(was == null ? '' : was) === String(val)) return false;
    row[col.key] = val; if (o.onEdit) o.onEdit(row, col.key, val, r);
    return true;
  }
  function startEdit(seed) {
    const col = cols[cur.c]; if (col.ro) return;
    const td = host.querySelector('td.act'); if (!td) return;
    const v = seed == null ? String(cellVal(cur.r, cur.c)) : seed;
    // a date cell is plain text, like the sheet: type 20/12/2026 or 2026-12-20, it is read either way
    td.innerHTML = '<input class="sh-ed"' + (col.list ? ' list="' + col.list + '"' : '') + ' value="' + shEsc(v) + '">';
    const inp = td.firstElementChild; inp.focus();
    if (seed == null) inp.select(); else if (inp.setSelectionRange) try { inp.setSelectionRange(v.length, v.length); } catch (e) {}
    editing = { r: cur.r, c: cur.c, inp };
  }
  function commit() {
    if (!editing) return; const e = editing; editing = null;
    if (setVal(e.r, e.c, e.inp.value) && o.onDirty) o.onDirty();
  }
  function clearSel() {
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
    const block = String(txt).replace(/\r/g, '').split('\n'); if (block.length && block[block.length - 1] === '') block.pop();
    let n = 0;
    block.forEach((ln, dr) => ln.split('\t').forEach((v, dc) => { if (setVal(cur.r + dr, cur.c + dc, v)) n++; }));
    anchor = { r: cur.r, c: cur.c };
    cur = { r: cur.r + block.length - 1, c: Math.min(cols.length - 1, cur.c + (block[0] || '').split('\t').length - 1) };
    pad(); if (n && o.onDirty) o.onDirty();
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

  const wrap = draw();
  host.addEventListener('mousedown', ev => {
    const grip = ev.target.closest('[data-grip]');
    if (grip) { shResize(ev, host, cols, +grip.dataset.grip, draw); return; }
    if (ev.target.classList.contains('sh-fill')) {
      ev.preventDefault(); fillFrom = Math.max(cur.r, anchor.r);
      const over = e2 => { const t = e2.target.closest('td[data-r]'); if (t) { cur = { r: +t.dataset.r, c: cur.c }; draw(); } };
      const up = e2 => { document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up);
        const t = e2.target.closest('td[data-r]'); if (t && +t.dataset.r > fillFrom) fillDown(+t.dataset.r); fillFrom = null; };
      document.addEventListener('mousemove', over); document.addEventListener('mouseup', up); return;
    }
    const td = ev.target.closest('td[data-r]'); if (!td) return;
    if (ev.target.classList.contains('sh-ed')) return;
    ev.preventDefault(); commit();
    const w = host.querySelector('.sh-wrap'); if (w) w.focus({ preventScroll: true });
    const r = +td.dataset.r, c = +td.dataset.c;
    if (ev.shiftKey) { cur = { r, c }; } else { cur = { r, c }; anchor = { r, c }; }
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
      if (ev.key === 'Escape') { editing.inp.value = String(cellVal(editing.r, editing.c)); editing = null; draw(); ev.preventDefault(); return; }
      if (ev.key === 'Enter') { ev.preventDefault(); move(1, 0); return; }
      if (ev.key === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1); return; }
      return;
    }
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'd') { ev.preventDefault(); if (cur.r > 0 && setVal(cur.r, cur.c, cellVal(cur.r - 1, cur.c))) { if (o.onDirty) o.onDirty(); } draw(); return; }
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'a') { ev.preventDefault(); anchor = { r: 0, c: 0 }; cur = { r: rows.length - 1, c: cols.length - 1 }; draw(); return; }
    if (k === 'ArrowDown') { ev.preventDefault(); move(1, 0, ev.shiftKey); return; }
    if (k === 'ArrowUp') { ev.preventDefault(); move(-1, 0, ev.shiftKey); return; }
    if (k === 'ArrowLeft') { ev.preventDefault(); move(0, -1, ev.shiftKey); return; }
    if (k === 'ArrowRight') { ev.preventDefault(); move(0, 1, ev.shiftKey); return; }
    if (k === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1); return; }
    if (k === 'Enter') { ev.preventDefault(); if (ev.shiftKey) move(-1, 0); else move(1, 0); return; }
    if (k === 'F2') { ev.preventDefault(); startEdit(String(cellVal(cur.r, cur.c))); return; }
    if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); clearSel(); return; }
    if (k === 'Home') { ev.preventDefault(); cur = { r: cur.r, c: 0 }; anchor = { r: cur.r, c: 0 }; draw(); return; }
    if (k.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); startEdit(k); return; }
  });
  host.addEventListener('copy', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); });
  host.addEventListener('cut', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); clearSel(); });
  host.addEventListener('paste', ev => { if (editing) return; const t = ev.clipboardData ? ev.clipboardData.getData('text') : ''; if (t === '') return; ev.preventDefault(); pasteText(t); });
  host.addEventListener('focusout', ev => { if (drawing || !editing) return; if (ev.target.classList && ev.target.classList.contains('sh-ed')) { commit(); draw(); } });
  return { redraw: draw, rows: () => rows, setRows: r => { rows = r; cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); } };
}

function shResize(ev, host, cols, i, draw) {
  ev.preventDefault(); const x0 = ev.clientX, w0 = cols[i].w || 110;
  const mv = e => { cols[i].w = Math.max(44, w0 + (e.clientX - x0)); const th = host.querySelector('th.sh-let[data-c="' + i + '"]'); if (th) th.style.width = cols[i].w + 'px'; };
  const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); draw(); };
  document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
}
// the sheet writes dates every which way: 2026-12-08, 08/12/2026, 8 Dec 2026
function shDate(s) {
  s = String(s || '').trim(); if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0'); }
  const d = new Date(s); return isNaN(d) ? String(s) : ymdOf(d);
}
