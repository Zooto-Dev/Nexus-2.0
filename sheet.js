/* Nexus 2.0 — a real spreadsheet, not a form.
   Letters across the top, numbers down the side, one boxed cell. Click and drag to select (the sheet
   scrolls when the mouse reaches its edge), Shift+click to extend, the row number or column letter
   for a whole row or column. Type to overwrite, F2 or double click to edit, Excel's keys for the rest
   (F1 lists them), right click for a menu, the corner square to fill down, Ctrl+C / Ctrl+V straight to
   and from Excel, a filter on every column, conditional colours, and Sum / Count / Average of the
   selection along the bottom. There is no Save button: a cell saves the moment it is left. */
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

/* ---- conditional formatting: a rule is {col, op, v, v2, color, whole} ---- */
const SH_CF_OPS = [
  ['gt', 'Greater than (>)'], ['lt', 'Less than (<)'], ['ge', 'Greater than or equal (≥)'], ['le', 'Less than or equal (≤)'], ['eq', 'Equal to (=)'], ['ne', 'Not equal to (≠)'],
  ['between', 'Between (inclusive)'], ['contains', 'Text contains'], ['notcontains', 'Text does not contain'], ['blank', 'Is blank'], ['notblank', 'Is not blank'],
  ['past', 'Date is past (before today)'], ['today', 'Date is today'], ['next', 'Date within the next N days'], ['future', 'Date is after today']
];
const SH_CF_COLORS = [['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['grey', 'Grey']];
function shRuleHit(rule, v, isDate) {
  const t = String(v == null ? '' : v).trim(), op = rule.op;
  if (op === 'blank') return t === '';
  if (op === 'notblank') return t !== '';
  if (t === '') return false;
  if (op === 'contains') return t.toLowerCase().includes(String(rule.v || '').toLowerCase());
  if (op === 'notcontains') return !t.toLowerCase().includes(String(rule.v || '').toLowerCase());
  if (['past', 'today', 'next', 'future'].includes(op)) {
    const d = shDate(t); if (!d) return false; const td = todayYmd();
    if (op === 'past') return d < td; if (op === 'today') return d === td; if (op === 'future') return d > td;
    const lim = ymdOf(new Date(Date.now() + num(rule.v) * 864e5)); return d >= td && d <= lim;
  }
  const isNum = x => String(x).trim() !== '' && isFinite(+String(x).replace(/,/g, ''));
  if (isDate) {
    const a = shDate(t), b = shDate(rule.v), b2 = shDate(rule.v2); if (!a || !b) return false;
    if (op === 'eq') return a === b; if (op === 'ne') return a !== b; if (op === 'gt') return a > b; if (op === 'lt') return a < b;
    if (op === 'ge') return a >= b; if (op === 'le') return a <= b; if (op === 'between') return b2 ? a >= (b < b2 ? b : b2) && a <= (b < b2 ? b2 : b) : false;
    return false;
  }
  if (op === 'eq' || op === 'ne') {
    const same = isNum(t) && isNum(rule.v) ? +t.replace(/,/g, '') === num(rule.v) : t.toLowerCase() === String(rule.v || '').trim().toLowerCase();
    return op === 'eq' ? same : !same;
  }
  if (!isNum(t)) return false;
  const a = +t.replace(/,/g, ''), b = num(rule.v), b2 = num(rule.v2);
  if (op === 'gt') return a > b; if (op === 'lt') return a < b; if (op === 'ge') return a >= b; if (op === 'le') return a <= b;
  if (op === 'between') return a >= Math.min(b, b2) && a <= Math.max(b, b2);
  return false;
}

const SH_KEYS = [
  ['Click + drag', 'Select cells (the sheet scrolls when you reach its edge)'], ['Shift + Click', 'Extend the selection'], ['Row number / column letter', 'Select a whole row / column (drag for more)'],
  ['Arrow keys', 'Move one cell'], ['Shift + Arrow', 'Extend the selection'], ['Ctrl + Arrow', 'Jump to the edge of the data'], ['Ctrl + Shift + Arrow', 'Select to the edge of the data'],
  ['Home / Ctrl + Home / Ctrl + End', 'Start of row / start of sheet / last used cell'], ['PageUp / PageDown', '20 rows up / down'],
  ['Shift + Space / Ctrl + Space', 'Whole row / whole column'], ['Ctrl + A', 'Select all'],
  ['Type', 'Replace the cell value'], ['F2 / Double click', 'Edit the cell'], ['Enter / Tab', 'Save and move down / right'], ['Esc', 'Cancel the edit'],
  ['Ctrl + Enter', 'Put the typed value in every selected cell'], ['Ctrl + ;', 'Today\'s date'], ['Alt + ↓ / ▾ click', 'Open the dropdown list'],
  ['Ctrl + C / X / V', 'Copy / Cut / Paste (to and from Excel too)'], ['Delete / Backspace', 'Clear the selection'], ['Ctrl + D / Ctrl + R', 'Fill from the cell above / on the left'],
  ['Ctrl + Z / Ctrl + Y', 'Undo / Redo (a whole paste or fill at once)'], ['Ctrl + + / Ctrl + -', 'Insert a row / delete row(s)'], ['Ctrl + Shift + L', 'Clear all filters'],
  ['Ctrl + F', 'Find'], ['Right click', 'Menu (copy, paste, rows, filter, sort, colour rules)'], ['F1', 'This list']
];
function shHelp() {
  shClosePops();
  const old = document.getElementById('shHelp'); if (old) old.remove();
  const d = document.createElement('div'); d.className = 'dlg-back'; d.id = 'shHelp';
  d.innerHTML = '<div class="dlg" style="max-width:620px"><div class="dlg-h">Sheet ki shortcut keys</div><table class="jckv">' +
    SH_KEYS.map(k => '<tr><td class="k"><b>' + esc(k[0]) + '</b></td><td class="v">' + esc(k[1]) + '</td></tr>').join('') +
    '</table><div class="dlg-f"><span class="grow"></span><button class="btn primary" data-x>OK</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.remove(); });
  d.addEventListener('keydown', e => { if (e.key === 'Escape') d.remove(); });
  d.querySelector('[data-x]').focus();
}

function sheetGrid(host, o) {
  // o: { cols:[{key,label,w,ro,roIf,roMsg,type,num,fmt,cls,list,choices,btn,onClick}], rows, blank(), onEdit(row,key,val), onDirty(),
  //      minRows, locked, freeze (columns kept in view), rowCls(row), rules() user colour rules, onFind(), onRules(colKey), onDeleteRows(rows) }
  // a phone keeps one column in view, not the two or three a desktop holds
  const cols = o.cols, minRows = o.minRows || 40, frz = Math.min(window.innerWidth < 700 ? Math.min(o.freeze || 0, 1) : (o.freeze || 0), cols.length);
  let rows = o.rows;
  let filters = {}, sortC = null, sortDir = 0;
  let view = [];
  let cur = { r: 0, c: cols.findIndex(x => !x.ro) }, anchor; if (cur.c < 0) cur.c = 0; anchor = { r: 0, c: cur.c };
  let editing = null, drawing = false, wrapEl = null, tdMap = [], numMap = [];
  const keep = o.keep || null;
  if (keep && keep.cur) { cur = Object.assign({}, keep.cur); anchor = Object.assign({}, keep.anchor || keep.cur); filters = keep.filters || {}; sortC = keep.sortC == null ? null : keep.sortC; sortDir = keep.sortDir || 0; }
  if (cur.c >= cols.length) cur.c = cols.length - 1; if (anchor.c >= cols.length) anchor.c = cols.length - 1;
  const undo = [], redo = []; let batch = null;
  const touched = new Map();   // row -> keys this person changed since the last save
  const touch = (row, key) => { if (!touched.has(row)) touched.set(row, new Set()); touched.get(row).add(key); };

  const isBlankRow = row => cols.every(c => c.ro || row[c.key] == null || String(row[c.key]).trim() === '');
  const pick = (row, col) => { let v = col.key != null ? row[col.key] : null; if ((v == null || String(v) === '') && col.fmt) v = col.fmt(row); return v; };
  // col.show formats a value for the screen only (1430 → 1,430); sorting and sums keep the raw value
  const disp = (row, c) => { const col = cols[c]; let v = pick(row, col); if (v == null) v = ''; return col.type === 'date' ? shDisp(v) : col.show && v !== '' ? String(col.show(v)) : String(v); };
  const raw = (row, c) => { const v = pick(row, cols[c]); return v == null ? '' : v; };
  const lockedAt = vi => !!(o.rowLocked && vi < view.length && o.rowLocked(rows[view[vi]]));
  let lockHit = false;
  const roAt = (vi, c) => { const col = cols[c]; return !!(col.ro || lockedAt(vi) || (col.roIf && vi < view.length && col.roIf(rows[view[vi]]))); };
  const choicesOf = col => col.choices ? (typeof col.choices === 'function' ? col.choices() : col.choices) : null;
  const sel = () => ({ r0: Math.min(cur.r, anchor.r), r1: Math.max(cur.r, anchor.r), c0: Math.min(cur.c, anchor.c), c1: Math.max(cur.c, anchor.c) });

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

  // the colour of a cell: its column's own rule, then the user's rules for this sheet, then the row's
  function cfFor(row) {
    const out = { row: o.rowCls ? (o.rowCls(row) || '') : '', cells: {} };
    if (isBlankRow(row)) return out;
    const rules = o.rules ? o.rules() || [] : [];
    rules.forEach(rule => {
      const c = cols.findIndex(x => x.key === rule.col || x.label === rule.col); if (c < 0) return;
      if (!shRuleHit(rule, raw(row, c), cols[c].type === 'date')) return;
      const cls = 'cf-' + (rule.color || 'yellow');
      if (rule.whole) { if (!/cf-/.test(out.row)) out.row += ' ' + cls; } else if (!out.cells[c]) out.cells[c] = cls;
    });
    return out;
  }
  const frzLeft = c => { let x = 38; for (let i = 0; i < c; i++) x += (cols[i].w || 110); return x; };

  // zoom: per sheet when the sheet keeps its place, else per person on this computer
  let zoom = (() => { const z = keep && keep.zoom ? keep.zoom : num((() => { try { return localStorage.getItem('nx_sh_zoom'); } catch (e) { return ''; } })()); return z >= 0.4 && z <= 2 ? z : 1; })();
  function setZoom(how) {
    const natural = 38 + cols.reduce((a, c) => a + (c.w || 110), 0);
    if (how === 'fit') zoom = Math.max(0.4, Math.min(1, Math.floor((wrapEl.clientWidth - 4) / natural * 100) / 100));
    else if (how === '100') zoom = 1;
    else zoom = Math.max(0.4, Math.min(2, Math.round((zoom + (how === '+' ? 0.1 : -0.1)) * 10) / 10));
    if (keep) keep.zoom = zoom; try { localStorage.setItem('nx_sh_zoom', String(zoom)); } catch (e) { }
    draw();
  }
  // Excel's double-click on a column edge: as wide as its longest value or header, within reason
  function autoFit(c) {
    const cv = autoFit.cv || (autoFit.cv = document.createElement('canvas').getContext('2d')); cv.font = '12px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    let w = cv.measureText(cols[c].label).width + 30;
    view.forEach(ri => { const t = disp(rows[ri], c); if (t) w = Math.max(w, cv.measureText(t).width + 16); });
    cols[c].w = Math.max(48, Math.min(420, Math.ceil(w))); draw();
  }
  // Google-Sheets style: while a date cell is being edited a calendar sits under it; typing still works
  let calEl = null;
  function closeCal() { if (calEl) { calEl.remove(); calEl = null; } }
  function showCal(inp, td) {
    closeCal();
    const MN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const pad2 = n => String(n).padStart(2, '0');
    const el = document.createElement('div'); el.className = 'sh-calpop'; calEl = el;
    let vy, vm;
    const picked = () => { const d = shDate(inp.value); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ''; };
    const seed = () => { const d = picked() || todayYmd(); vy = +d.slice(0, 4); vm = +d.slice(5, 7) - 1; };
    const render = () => {
      const sel = picked(), tdy = todayYmd();
      const first = new Date(vy, vm, 1).getDay(), days = new Date(vy, vm + 1, 0).getDate();
      let h = '<div class="sh-calhd"><button type="button" data-cal="-1" title="Previous month">&#8249;</button><b>' + MN[vm] + ' ' + vy + '</b><button type="button" data-cal="1" title="Next month">&#8250;</button></div><div class="sh-calgrid">';
      ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(w => { h += '<span class="sh-calw">' + w + '</span>'; });
      for (let k = 0; k < first; k++) h += '<span></span>';
      for (let d = 1; d <= days; d++) {
        const iso = vy + '-' + pad2(vm + 1) + '-' + pad2(d);
        h += '<button type="button" class="sh-cald' + (iso === sel ? ' on' : '') + (iso === tdy ? ' now' : '') + '" data-day="' + iso + '">' + d + '</button>';
      }
      el.innerHTML = h + '</div><div class="sh-calft"><button type="button" data-day="' + tdy + '">Today</button><button type="button" data-clear="1">Clear</button></div>';
    };
    const place = () => {
      if (!calEl) return;
      const rc = td.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight;
      let top = rc.bottom + 2; if (top + ht > innerHeight - 4 && rc.top - ht - 2 > 4) top = rc.top - ht - 2;
      el.style.left = Math.max(4, Math.min(rc.left, innerWidth - w - 4)) + 'px'; el.style.top = Math.max(4, top) + 'px';
    };
    seed(); render(); document.body.appendChild(el); place();
    // keep the cell's input focused, so the edit isn't committed by a blur
    el.addEventListener('mousedown', e => e.preventDefault());
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !editing || editing.inp !== inp) return;
      if (b.dataset.cal) { vm += +b.dataset.cal; if (vm < 0) { vm = 11; vy--; } if (vm > 11) { vm = 0; vy++; } render(); place(); inp.focus(); return; }
      inp.value = b.dataset.clear ? '' : shDisp(b.dataset.day);
      commit(); draw(); focusWrap();
    });
    inp.addEventListener('input', () => { if (picked()) { seed(); render(); } else render(); });
    if (wrapEl) wrapEl.addEventListener('scroll', place, { passive: true });
  }
  function draw() {
    closeCal(); drawing = true; buildView(); pad();
    const had = host.contains(document.activeElement);
    const at = wrapEl && host.contains(wrapEl) ? { t: wrapEl.scrollTop, l: wrapEl.scrollLeft } : (keep && keep.scroll) || null;
    const fz = c => c < frz ? ' style="position:sticky;left:' + frzLeft(c) + 'px;z-index:2"' : '';
    const fzh = c => ' style="width:' + (cols[c].w || 110) + 'px' + (c < frz ? ';position:sticky;left:' + frzLeft(c) + 'px;z-index:5' : '') + '"';
    const fzh2 = c => c < frz ? ' style="position:sticky;left:' + frzLeft(c) + 'px;z-index:5"' : '';
    let h = '<div class="sh-wrap" tabindex="0"><table class="sh"><thead><tr><th class="sh-corner" title="Select all"></th>' +
      cols.map((c, i) => '<th class="sh-let' + (i === frz - 1 ? ' sh-frzl' : '') + '" data-c="' + i + '"' + fzh(i) + '>' + SH_COLS(i) + '<span class="sh-grip" data-grip="' + i + '"></span></th>').join('') + '</tr>' +
      '<tr><th class="sh-num">1</th>' + cols.map((c, i) => '<th class="sh-head' + (c.ro ? ' ro' : '') + (i === frz - 1 ? ' sh-frzl' : '') + '"' + fzh2(i) + ' title="' + shEsc(c.label) + '">' + shEsc(c.label) +
        (c.btn ? '' : '<span class="sh-fbtn' + (filters[i] || sortC === i ? ' on' : '') + '" data-fc="' + i + '" title="Filter / sort">▾</span>') + '</th>').join('') + '</tr></thead><tbody>';
    // a group (o.groupKey) of neighbouring rows shows its merge columns once, on its first row, like merged cells
    const gk = view.map(ri => (o.groupKey ? o.groupKey(rows[ri]) || '' : ''));
    view.forEach((ri, r) => {
      const row = rows[ri]; const cf = cfFor(row);
      const prev = !!gk[r] && gk[r] === gk[r - 1], next = !!gk[r] && gk[r] === gk[r + 1];
      const lk = !!(o.rowLocked && o.rowLocked(row));
      const grp = prev || next ? ' sh-grp' + (!prev ? ' sh-grp-s' : '') + (!next ? ' sh-grp-e' : '') : '';
      h += '<tr class="' + (cf.row + (grp ? ' g' + grp : '') + (lk ? ' sh-lk' : '')).trim() + '"><th data-vr="' + r + '" class="sh-num' + grp + '">' + (ri + 2) + '</th>' +
        cols.map((c, i) => {
          const ro = c.ro || (lk && !c.btn) || (c.roIf && c.roIf(row));
          const mc = c.merge && prev;
          const cls = (c.btn ? 'sh-btnc ' : '') + (c.onClick && !c.btn && !mc ? 'sh-link ' : '') + (ro ? 'ro ' : '') + (c.num || c.type === 'number' ? 'num ' : '') + (i === frz - 1 ? 'sh-frzl ' : '') + (c.merge && next ? 'mg-nb ' : '') + (mc ? 'mg-c ' : (c.cls ? (c.cls(row) || '') + ' ' : '') + (cf.cells[i] || ''));
          const txt = mc ? '' : disp(row, i);
          const wc = c.wrap ? ' sh-wrapc' : '';
          return '<td data-r="' + r + '" data-c="' + i + '" class="' + (cls + wc).trim() + '"' + fz(i) + (txt.length * 7 > (c.w || 110) - 10 ? ' title="' + shEsc(txt) + '"' : '') + '>' + shEsc(txt) + '</td>';
        }).join('') + '</tr>';
    });
    h += '</tbody></table></div><div class="sh-stat"><span class="sh-stat-l"></span><span class="grow"></span><span class="sh-stat-r"></span>' +
      '<span class="sh-zoom" title="Zoom (Fit puts every column on the screen)"><button data-z="-" title="Zoom out">−</button><b data-z="100">' + Math.round(zoom * 100) + '%</b><button data-z="+" title="Zoom in">+</button><button data-z="fit" class="sh-zfit">Fit</button></span></div>';
    host.innerHTML = h;
    wrapEl = host.firstElementChild;
    wrapEl.firstElementChild.style.zoom = zoom;
    if (at) { wrapEl.scrollTop = at.t; wrapEl.scrollLeft = at.l; }
    if (keep) wrapEl.addEventListener('scroll', () => { keep.scroll = { t: wrapEl.scrollTop, l: wrapEl.scrollLeft }; }, { passive: true });
    tdMap = []; numMap = [];
    wrapEl.querySelectorAll('tbody tr').forEach((tr, r) => { tdMap[r] = Array.from(tr.querySelectorAll('td')); numMap[r] = tr.firstElementChild; });
    painted = { r0: 0, r1: -1, c0: 0, c1: -1, ar: -1, ac: -1 };
    if (had) wrapEl.focus({ preventScroll: true });
    drawing = false;
    paint(true);
    return wrapEl;
  }

  // selection is only a matter of classes: moving it never rebuilds the sheet
  let painted = { r0: 0, r1: -1, c0: 0, c1: -1, ar: -1, ac: -1 };
  function paint(scroll) {
    if (!wrapEl) return;
    const p = painted;
    for (let r = p.r0; r <= p.r1; r++) { if (numMap[r]) numMap[r].classList.remove('on'); for (let c = p.c0; c <= p.c1; c++) { const td = tdMap[r] && tdMap[r][c]; if (td) td.classList.remove('sel'); } }
    if (p.ar >= 0) { const td = tdMap[p.ar] && tdMap[p.ar][p.ac]; if (td) { td.classList.remove('act'); td.querySelectorAll('.sh-fill,.sh-ddb').forEach(x => x.remove()); } }
    const s = sel();
    for (let r = s.r0; r <= s.r1; r++) { if (numMap[r]) numMap[r].classList.add('on'); for (let c = s.c0; c <= s.c1; c++) { const td = tdMap[r] && tdMap[r][c]; if (td) td.classList.add('sel'); } }
    const act = tdMap[cur.r] && tdMap[cur.r][cur.c];
    if (act) {
      act.classList.add('act');
      if (!editing) {
        act.insertAdjacentHTML('beforeend', '<span class="sh-fill"></span>');
        if (cols[cur.c].choices && !roAt(cur.r, cur.c) && !o.locked) act.insertAdjacentHTML('beforeend', '<span class="sh-ddb" title="Open the list (Alt+↓)">▾</span>');
      }
      if (scroll && !(keep && keep.quiet)) scrollTo(act);
    }
    if (keep) { if (wrapEl) keep.scroll = { t: wrapEl.scrollTop, l: wrapEl.scrollLeft }; keep.quiet = false; keep.cur = Object.assign({}, cur); keep.anchor = Object.assign({}, anchor); keep.filters = filters; keep.sortC = sortC; keep.sortDir = sortDir; }
    painted = { r0: s.r0, r1: s.r1, c0: s.c0, c1: s.c1, ar: cur.r, ac: cur.c };
    status();
  }
  function scrollTo(td) {
    const w = wrapEl, b = w.getBoundingClientRect(), t = td.getBoundingClientRect();
    const head = Math.round(58 * zoom), left = cur.c < frz ? 0 : frzLeft(frz) * zoom;
    if (t.top < b.top + head) w.scrollTop -= (b.top + head - t.top);
    else if (t.bottom > b.bottom - 14) w.scrollTop += (t.bottom - b.bottom + 14);
    if (cur.c >= frz) {
      if (t.left < b.left + left) w.scrollLeft -= (b.left + left - t.left);
      else if (t.right > b.right - 14) w.scrollLeft += (t.right - b.right + 14);
    }
  }
  // Excel's status bar: Count, and Sum / Average when numbers are selected
  function status() {
    const st = host.querySelector('.sh-stat-r'), sl = host.querySelector('.sh-stat-l'); if (!st) return;
    const s = sel(); let n = 0, k = 0, sum = 0;
    if ((s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1) > 1) {
      for (let r = s.r0; r <= Math.min(s.r1, view.length - 1); r++) for (let c = s.c0; c <= s.c1; c++) {
        const v = String(cellVal(r, c)).trim(); if (v === '') continue; n++;
        const x = +v.replace(/,/g, ''); if (cols[c].type !== 'date' && isFinite(x)) { k++; sum += x; }
      }
    }
    st.textContent = n ? 'Count: ' + n + (k ? '    Sum: ' + qtyFmt(r3(sum)) + '    Average: ' + qtyFmt(r3(sum / k)) : '') : '';
    const fl = Object.keys(filters).length;
    sl.textContent = SH_COLS(cur.c) + (view[cur.r] != null ? (view[cur.r] + 2) : '') + (fl || sortC != null ? '   ·   filter / sort on (Ctrl+Shift+L clears it)' : '') + (window.matchMedia && matchMedia('(pointer: coarse)').matches ? '   ·   tap a cell, tap again to type · long-press for the menu' : '   ·   F1 = shortcut keys, right-click = menu');
  }

  /* ---- editing, with grouped undo / redo ---- */
  function op(fn) { const b = []; batch = b; lockHit = false; try { fn(); } finally { batch = null; } if (lockHit && o.rowLockMsg) flash(o.rowLockMsg, 'err'); if (b.length) { undo.push(b); if (undo.length > 300) undo.shift(); redo.length = 0; if (o.onDirty) o.onDirty(); } return b.length; }
  function setVal(vi, c, v) {
    if (o.locked) return false;
    const col = cols[c]; if (!col || col.ro || col.btn) return false;
    if (col.roIf && vi < view.length && col.roIf(rows[view[vi]])) return false;
    if (lockedAt(vi)) { lockHit = true; return false; }
    const row = R(vi); const was = row[col.key];
    let val;
    if (col.type === 'date') { val = shDate(v); if (val == null) { flash(esc(col.label) + ' takes a date only, like 20/12/2026.', 'err'); return false; } }
    else if (col.type === 'number') { const t = String(v).trim().replace(/,/g, ''); if (t !== '' && !isFinite(+t)) { flash(esc(col.label) + ' takes a number only.', 'err'); return false; } val = t === '' ? '' : +t; }
    else val = String(v).trim();
    const L = choicesOf(col);
    if (L && val !== '') {
      const hit = L.find(x => String(x).toLowerCase() === String(val).toLowerCase());
      if (hit == null) { flash(esc(col.label) + ' takes only: ' + L.map(esc).join(', '), 'err'); return false; }
      val = hit;
    }
    if (String(was == null ? '' : was) === String(val)) return false;
    const rec = { row, key: col.key, old: was == null ? '' : was, val };
    if (batch) batch.push(rec); else { undo.push([rec]); redo.length = 0; }
    row[col.key] = val; touch(row, col.key); if (o.onEdit) o.onEdit(row, col.key, val, vi);
    return true;
  }
  function undoRedo(from, to, back) {
    const g = from.pop(); if (!g) { flash(back ? 'Nothing to undo.' : 'Nothing to redo.'); return; }
    (back ? g.slice().reverse() : g).forEach(u => { u.row[u.key] = back ? u.old : u.val; touch(u.row, u.key); if (o.onEdit) o.onEdit(u.row, u.key, u.row[u.key], -1); });
    to.push(g); if (o.onDirty) o.onDirty(); draw();
  }
  function startEdit(seed) {
    if (editing) return;   // already open (a touch double tap also fires dblclick)
    if (o.locked) { flash(o.locked, 'err'); return; }
    const col = cols[cur.c]; if (col.ro || col.btn) return;
    if (lockedAt(cur.r)) { if (o.rowLockMsg) flash(o.rowLockMsg, 'err'); return; }
    if (roAt(cur.r, cur.c)) { if (col.roMsg) flash(col.roMsg, 'err'); return; }
    const td = tdMap[cur.r] && tdMap[cur.r][cur.c]; if (!td) return;
    const v = seed == null ? String(cellVal(cur.r, cur.c)) : seed;
    let list = col.list;
    const L = choicesOf(col);
    if (!list && L) {
      list = 'shdl_' + cur.c; let dl = document.getElementById(list);
      if (!dl) { dl = document.createElement('datalist'); dl.id = list; document.body.appendChild(dl); }
      dl.innerHTML = L.map(x => '<option value="' + shEsc(x) + '">').join('');
    }
    td.innerHTML = '<input class="sh-ed"' + (list ? ' list="' + list + '"' : '') + ' value="' + shEsc(v) + '">';
    const inp = td.firstElementChild; editing = { r: cur.r, c: cur.c, inp }; inp.focus();
    if (col.type === 'date') showCal(inp, td);
    if (seed == null) inp.select(); else if (inp.setSelectionRange) try { inp.setSelectionRange(v.length, v.length); } catch (e) {}
  }
  function commit() {
    closeCal(); if (!editing || !editing.inp) { editing = null; return false; } const e = editing; editing = null;
    return op(() => setVal(e.r, e.c, e.inp.value)) > 0;
  }
  function fillSel(v) { const s = sel(); op(() => { for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) setVal(r, c, v); }); draw(); }
  function clearSel() {
    if (o.locked) { flash(o.locked, 'err'); return; }
    const s = sel(); op(() => { for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) setVal(r, c, ''); }); draw();
  }
  function selText() {
    const s = sel(), out = [];
    for (let r = s.r0; r <= s.r1; r++) { const line = []; for (let c = s.c0; c <= s.c1; c++) line.push(cellVal(r, c)); out.push(line.join('\t')); }
    return out.join('\n');
  }
  function pasteText(txt) {
    if (o.locked) { flash(o.locked, 'err'); return; }
    const block = String(txt).replace(/\r/g, '').split('\n'); if (block.length && block[block.length - 1] === '') block.pop();
    const s = sel(), w = (block[0] || '').split('\t').length;
    // one value pasted over a selection fills all of it, as in Excel
    if (block.length === 1 && w === 1 && (s.r1 > s.r0 || s.c1 > s.c0)) { fillSel(block[0]); return; }
    op(() => block.forEach((ln, dr) => ln.split('\t').forEach((v, dc) => { if (s.c0 + dc < cols.length) setVal(s.r0 + dr, s.c0 + dc, v); })));
    anchor = { r: s.r0, c: s.c0 }; cur = { r: s.r0 + block.length - 1, c: Math.min(cols.length - 1, s.c0 + w - 1) };
    draw(); flash(block.length + ' row(s) pasted.');
  }
  function fillDown(toR) {
    const s = sel(), span = s.r1 - s.r0 + 1;
    op(() => { for (let r = s.r1 + 1; r <= toR; r++) for (let c = s.c0; c <= s.c1; c++) setVal(r, c, cellVal(s.r0 + ((r - s.r1 - 1) % span), c)); });
    cur = { r: toR, c: s.c1 }; anchor = { r: s.r0, c: s.c0 }; draw();
  }
  function ctrlD() {
    const s = sel();
    if (s.r1 > s.r0) op(() => { for (let r = s.r0 + 1; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) setVal(r, c, cellVal(s.r0, c)); });
    else if (s.r0 > 0) op(() => { for (let c = s.c0; c <= s.c1; c++) setVal(s.r0, c, cellVal(s.r0 - 1, c)); });
    draw();
  }
  function ctrlR() {
    const s = sel();
    if (s.c1 > s.c0) op(() => { for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0 + 1; c <= s.c1; c++) setVal(r, c, cellVal(r, s.c0)); });
    else if (s.c0 > 0) op(() => { for (let r = s.r0; r <= s.r1; r++) setVal(r, s.c0, cellVal(r, s.c0 - 1)); });
    draw();
  }
  function insertRow() {
    if (o.locked) { flash(o.locked, 'err'); return; }
    if (sortC != null || Object.keys(filters).length) { flash('A filter or sort is on — clear it with Ctrl+Shift+L, then insert the row.', 'err'); return; }
    const s = sel(); const at = view[s.r0]; rows.splice(at == null ? rows.length : at, 0, o.blank());
    const c = Math.max(0, cols.findIndex(x => !x.ro)); cur = { r: s.r0, c }; anchor = { r: s.r0, c }; draw();
  }
  function deleteRows() {
    if (o.locked) { flash(o.locked, 'err'); return; }
    const s = sel(); const picked = []; for (let r = s.r0; r <= Math.min(s.r1, view.length - 1); r++) picked.push(rows[view[r]]);
    const all = picked.filter(r => !isBlankRow(r));
    const real = all.filter(r => !(o.rowLocked && o.rowLocked(r)));
    if (all.length > real.length && o.rowLockMsg) flash((all.length - real.length) + ' locked row(s) left as they are. ' + o.rowLockMsg, 'err');
    if (!real.length) return;
    if (!confirm(real.length + ' row(s) will be deleted. This cannot be undone with Ctrl+Z. Continue?')) return;
    if (o.onDeleteRows) o.onDeleteRows(real);
    const gone = new Set(real); rows = rows.filter(r => !gone.has(r));
    cur = { r: s.r0, c: cur.c }; anchor = { r: s.r0, c: cur.c }; draw();
    flash(real.length + ' row(s) deleted.');
  }
  function edgeMove(dr, dc, keep) {
    if (editing) commit();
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
    goTo(r, c, keep, true);
  }
  function goTo(r, c, keep, redrawn) {
    const hadEdit = !!editing; if (hadEdit) commit();
    cur = { r: Math.max(0, r), c: Math.max(0, Math.min(cols.length - 1, c)) };
    if (!keep) anchor = { r: cur.r, c: cur.c };
    if (hadEdit || redrawn || cur.r >= view.length - 1) draw(); else paint(true);
  }
  const move = (dr, dc, keep) => goTo(cur.r + dr, cur.c + dc, keep);
  function lastUsed() { let r = view.length - 1; while (r > 0 && isBlankRow(rows[view[r]])) r--; return r; }

  /* ---- popups: the filter, the dropdown list, the right-click menu ---- */
  function openFilter(c, thEl) {
    shClosePops();
    const vals = Array.from(new Set(rows.filter(r => !isBlankRow(r)).map(r => disp(r, c)))).sort();
    const sl = filters[c];
    const pop = document.createElement('div'); pop.className = 'sh-pop'; pop.id = 'shPop';
    pop.innerHTML = '<a data-s="az">Sort smallest to largest</a><a data-s="za">Sort largest to smallest</a><div class="sh-pop-sep"></div>' +
      '<input class="sh-pop-q" placeholder="Search…">' +
      '<label class="sh-pop-all"><input type="checkbox" data-all' + (!sl ? ' checked' : '') + '> (Select all)</label>' +
      '<div class="sh-pop-l">' + vals.slice(0, 400).map(v => '<label><input type="checkbox" data-v="' + shEsc(v) + '"' + (!sl || sl.has(v) ? ' checked' : '') + '> ' + (v === '' ? '<i>(Blanks)</i>' : shEsc(v)) + '</label>').join('') + '</div>' +
      '<div class="sh-pop-f"><button class="btn sm" data-s="clear">Clear</button><span class="grow"></span><button class="btn sm primary" data-s="ok">OK</button></div>';
    document.body.appendChild(pop);
    const rc = thEl.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - 270)) + 'px';
    pop.style.top = Math.min(rc.bottom + 2, window.innerHeight - 340) + 'px';
    pop.addEventListener('click', ev => {
      const t = ev.target; const s = t.dataset ? t.dataset.s : '';
      if (t.hasAttribute && t.hasAttribute('data-all')) { pop.querySelectorAll('.sh-pop-l input').forEach(i => { i.checked = t.checked; }); return; }
      if (s === 'az' || s === 'za') { sortC = c; sortDir = s === 'az' ? 1 : -1; shClosePops(); draw(); }
      else if (s === 'clear') { delete filters[c]; if (sortC === c) { sortC = null; sortDir = 0; } shClosePops(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); }
      else if (s === 'ok') {
        const on = new Set(Array.from(pop.querySelectorAll('.sh-pop-l input')).filter(i => i.checked).map(i => i.dataset.v));
        if (on.size >= vals.length) delete filters[c]; else filters[c] = on;
        shClosePops(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw();
      }
    });
    const q = pop.querySelector('.sh-pop-q');
    q.addEventListener('input', () => { const t = norm(q.value); pop.querySelectorAll('.sh-pop-l label').forEach(l => { l.style.display = !t || norm(l.textContent).includes(t) ? '' : 'none'; }); });
    q.focus();
    setTimeout(() => document.addEventListener('mousedown', shOutside), 0);
  }
  function openList() {
    const col = cols[cur.c]; const L = choicesOf(col); if (!L || o.locked || roAt(cur.r, cur.c)) return;
    shClosePops();
    const td = tdMap[cur.r] && tdMap[cur.r][cur.c]; if (!td) return;
    const now = String(cellVal(cur.r, cur.c));
    const pop = document.createElement('div'); pop.className = 'sh-pop sh-dd'; pop.id = 'shPop';
    pop.innerHTML = L.map((x, i) => '<a data-i="' + i + '" class="' + (String(x) === now ? 'on' : '') + '">' + shEsc(x) + '</a>').join('') + (now ? '<div class="sh-pop-sep"></div><a data-i="-1" class="muted">Clear</a>' : '');
    document.body.appendChild(pop);
    const rc = td.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - 200)) + 'px'; pop.style.width = Math.max(150, rc.width) + 'px';
    pop.style.top = Math.max(8, Math.min(rc.bottom + 1, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    pop.addEventListener('mousedown', ev => {
      const a = ev.target.closest('a[data-i]'); if (!a) return; ev.preventDefault();
      const i = +a.dataset.i; shClosePops(); op(() => setVal(cur.r, cur.c, i < 0 ? '' : L[i])); draw(); focusWrap();
    });
    setTimeout(() => document.addEventListener('mousedown', shOutside), 0);
  }
  function openMenu(x, y) {
    shClosePops();
    const items = [['cut', 'Cut', 'Ctrl+X'], ['copy', 'Copy', 'Ctrl+C'], ['paste', 'Paste', 'Ctrl+V'], ['-'], ['clear', 'Clear contents', 'Delete'], ['fill', 'Fill down', 'Ctrl+D'], ['-'],
      ['ins', 'Insert row above', 'Ctrl++'], ['del', 'Delete row(s)', 'Ctrl+-'], ['-'],
      ['fv', 'Filter by this value', ''], ['az', 'Sort smallest to largest', ''], ['za', 'Sort largest to smallest', ''], ['nof', 'Clear all filters', 'Ctrl+Shift+L'], ['-'],
      ['cf', 'Conditional formatting…', ''], ['help', 'Shortcut keys', 'F1']].filter(i => i[0] !== 'cf' || o.onRules);
    const pop = document.createElement('div'); pop.className = 'sh-pop sh-menu'; pop.id = 'shPop';
    pop.innerHTML = items.map(i => i[0] === '-' ? '<div class="sh-pop-sep"></div>' : '<a data-m="' + i[0] + '"><span>' + esc(i[1]) + '</span><span class="muted">' + esc(i[2]) + '</span></a>').join('');
    document.body.appendChild(pop);
    pop.style.left = Math.max(8, Math.min(x, window.innerWidth - 280)) + 'px'; pop.style.top = Math.max(8, Math.min(y, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    pop.addEventListener('mousedown', ev => {
      const a = ev.target.closest('a[data-m]'); if (!a) return; ev.preventDefault();
      const m = a.dataset.m; shClosePops(); focusWrap();
      if (m === 'copy' || m === 'cut') { const t = selText(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { if (m === 'cut') clearSel(); flash('Copied.'); }).catch(() => flash('Use Ctrl+C.', 'err')); }
      else if (m === 'paste') { (navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.reject()).then(t => { if (t) pasteText(t); }).catch(() => flash('The browser blocked paste — use Ctrl+V.', 'err')); }
      else if (m === 'clear') clearSel();
      else if (m === 'fill') ctrlD();
      else if (m === 'ins') insertRow();
      else if (m === 'del') deleteRows();
      else if (m === 'fv') { filters[cur.c] = new Set([cellVal(cur.r, cur.c)]); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); }
      else if (m === 'az' || m === 'za') { sortC = cur.c; sortDir = m === 'az' ? 1 : -1; draw(); }
      else if (m === 'nof') { filters = {}; sortC = null; sortDir = 0; draw(); }
      else if (m === 'cf') o.onRules(cols[cur.c].key);
      else if (m === 'help') shHelp();
    });
    setTimeout(() => document.addEventListener('mousedown', shOutside), 0);
  }

  /* ---- the mouse: drag to select, with the sheet scrolling under the pointer at its edges ---- */
  function drag(onCell, onUp) {
    let lx = -1, ly = -1;
    const over = e => { lx = e.clientX; ly = e.clientY; if (e.target && e.target.closest) onCell(e.target); };
    const tick = setInterval(() => {
      if (lx < 0 || !wrapEl) return;
      const b = wrapEl.getBoundingClientRect(); let dy = 0, dx = 0;
      if (ly > b.bottom - 18) dy = Math.min(60, ly - b.bottom + 18); else if (ly < b.top + 58 * zoom) dy = -Math.min(60, b.top + 58 * zoom - ly);
      if (lx > b.right - 18) dx = Math.min(80, lx - b.right + 18); else if (lx < b.left + frzLeft(frz) && cur.c >= frz) dx = -Math.min(80, b.left + frzLeft(frz) - lx);
      if (!dy && !dx) return;
      wrapEl.scrollTop += dy; wrapEl.scrollLeft += dx;
      const el = document.elementFromPoint(Math.max(b.left + frzLeft(frz) + 4, Math.min(lx, b.right - 6)), Math.max(b.top + 48, Math.min(ly, b.bottom - 6)));
      if (el && el.closest) onCell(el);
    }, 40);
    const up = e => { clearInterval(tick); document.removeEventListener('mousemove', over); document.removeEventListener('mouseup', up); if (onUp) onUp(e); };
    document.addEventListener('mousemove', over); document.addEventListener('mouseup', up);
  }
  const focusWrap = () => { if (wrapEl) wrapEl.focus({ preventScroll: true }); };
  host.addEventListener('mousedown', ev => {
    if (ev.button === 2) {   // right click keeps a selection it lands in, else selects that cell
      const td = ev.target.closest('td[data-r]');
      if (td) { const r = +td.dataset.r, c = +td.dataset.c, s = sel(); if (!(r >= s.r0 && r <= s.r1 && c >= s.c0 && c <= s.c1)) { if (editing) { commit(); cur = { r, c }; anchor = { r, c }; draw(); } else { cur = { r, c }; anchor = { r, c }; paint(false); } } }
      return;
    }
    if (ev.target.closest('.sh-ddb')) { ev.preventDefault(); openList(); return; }
    const zb = ev.target.closest('[data-z]');
    if (zb) { ev.preventDefault(); setZoom(zb.dataset.z); return; }
    const btd = ev.target.closest('td[data-r]');
    if (btd && cols[+btd.dataset.c] && cols[+btd.dataset.c].btn) { ev.preventDefault(); if (editing) { commit(); draw(); } const col = cols[+btd.dataset.c]; if (col.onClick) col.onClick(rows[view[+btd.dataset.r]], +btd.dataset.r); return; }
    const fb = ev.target.closest('.sh-fbtn');
    if (fb) { ev.preventDefault(); ev.stopPropagation(); openFilter(+fb.dataset.fc, fb.closest('th')); return; }
    const grip = ev.target.closest('[data-grip]');
    if (grip && ev.detail === 2) { ev.preventDefault(); autoFit(+grip.dataset.grip); return; }   // double-click a column edge: fit it to its content
    if (grip) { shResize(ev, host, cols, +grip.dataset.grip, draw); return; }
    const rn = ev.target.closest('th[data-vr]');
    if (rn) {   // the row number takes the whole row; dragging takes more rows
      ev.preventDefault(); if (editing) { commit(); draw(); }
      const r0 = ev.shiftKey ? anchor.r : +rn.dataset.vr; anchor = { r: r0, c: 0 }; cur = { r: +rn.dataset.vr, c: cols.length - 1 }; paint(false); focusWrap();
      drag(el => { const t = el.closest('th[data-vr],td[data-r]'); if (!t || !host.contains(t)) return; const r = +(t.dataset.vr != null ? t.dataset.vr : t.dataset.r); if (r !== cur.r) { cur = { r, c: cols.length - 1 }; paint(false); } });
      return;
    }
    const cl = ev.target.closest('th.sh-let');
    if (cl) {   // the letter takes the whole column; dragging takes more columns
      ev.preventDefault(); if (editing) { commit(); draw(); }
      const c0 = ev.shiftKey ? anchor.c : +cl.dataset.c; anchor = { r: 0, c: c0 }; cur = { r: view.length - 1, c: +cl.dataset.c }; paint(false); focusWrap();
      drag(el => { const t = el.closest('th.sh-let,td[data-c]'); if (!t || !host.contains(t)) return; const c = +t.dataset.c; if (c !== cur.c) { cur = { r: view.length - 1, c }; paint(false); } });
      return;
    }
    if (ev.target.closest('th.sh-corner')) { ev.preventDefault(); if (editing) { commit(); draw(); } anchor = { r: 0, c: 0 }; cur = { r: view.length - 1, c: cols.length - 1 }; paint(false); focusWrap(); return; }
    if (ev.target.classList.contains('sh-fill')) {
      ev.preventDefault();
      const s = sel(); let hi = s.r1;
      const mark = () => { host.querySelectorAll('td.fillto').forEach(x => x.classList.remove('fillto')); for (let r = s.r1 + 1; r <= hi; r++) for (let c = s.c0; c <= s.c1; c++) { const el = tdMap[r] && tdMap[r][c]; if (el) el.classList.add('fillto'); } };
      drag(el => { const t = el.closest('td[data-r]'); if (t && host.contains(t) && +t.dataset.r !== hi) { hi = Math.max(s.r1, +t.dataset.r); mark(); } }, () => { if (hi > s.r1) fillDown(hi); else mark(); });
      return;
    }
    const td = ev.target.closest('td[data-r]'); if (!td) return;
    if (ev.target.classList.contains('sh-ed')) return;
    ev.preventDefault();
    const r = +td.dataset.r, c = +td.dataset.c;
    // on a touch screen a tap selects and a second tap on the same cell opens it for typing (the keyboard comes up)
    if (!editing && !ev.shiftKey && cur.r === r && cur.c === c && anchor.r === r && anchor.c === c && window.matchMedia && matchMedia('(pointer: coarse)').matches) { startEdit(); return; }
    if (editing) { commit(); cur = { r, c }; if (!ev.shiftKey) anchor = { r, c }; draw(); }
    else { cur = { r, c }; if (!ev.shiftKey) anchor = { r, c }; paint(false); }
    focusWrap();
    drag(el => { const t = el.closest('td[data-r]'); if (!t || !host.contains(t)) return; const r2 = +t.dataset.r, c2 = +t.dataset.c; if (r2 !== cur.r || c2 !== cur.c) { cur = { r: r2, c: c2 }; paint(false); } });
  });
  host.addEventListener('contextmenu', ev => { if (ev.target.closest('td[data-r],th[data-vr],th.sh-let')) { ev.preventDefault(); openMenu(ev.clientX, ev.clientY); } });
  // a clickable value (col.onClick without btn) opens its detail on a plain click
  host.addEventListener('click', ev => {
    const td = ev.target.closest('td.sh-link'); if (!td || ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
    const col = cols[+td.dataset.c], vi = +td.dataset.r; if (col && col.onClick && vi < view.length) col.onClick(rows[view[vi]], vi);
  });
  host.addEventListener('dblclick', ev => { if (ev.target.closest('td[data-r]') && !ev.target.closest('.sh-ddb')) startEdit(); });

  /* ---- the keyboard: Excel's keys ---- */
  host.addEventListener('keydown', ev => {
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    if (editing) {
      if (k === 'Escape') { editing = null; draw(); ev.preventDefault(); return; }
      if (k === 'Enter' && mod) { ev.preventDefault(); const v = editing.inp.value; editing = null; fillSel(v); return; }
      if (k === 'Enter') { ev.preventDefault(); move(ev.shiftKey ? -1 : 1, 0); return; }
      if (k === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1); return; }
      if (mod && k === ';') { ev.preventDefault(); editing.inp.value = shDisp(todayYmd()); return; }
      return;
    }
    if (k === 'F1' || (mod && k === '/')) { ev.preventDefault(); shHelp(); return; }
    if (k === 'Escape') { shClosePops(); anchor = { r: cur.r, c: cur.c }; paint(false); return; }
    if (mod && !ev.shiftKey && k.toLowerCase() === 'z') { ev.preventDefault(); undoRedo(undo, redo, true); return; }
    if (mod && (k.toLowerCase() === 'y' || (ev.shiftKey && k.toLowerCase() === 'z'))) { ev.preventDefault(); undoRedo(redo, undo, false); return; }
    if (mod && k.toLowerCase() === 'd') { ev.preventDefault(); ctrlD(); return; }
    if (mod && k.toLowerCase() === 'r') { ev.preventDefault(); ctrlR(); return; }
    if (mod && !ev.shiftKey && k.toLowerCase() === 'a') { ev.preventDefault(); anchor = { r: 0, c: 0 }; cur = { r: view.length - 1, c: cols.length - 1 }; paint(false); return; }
    if (mod && k.toLowerCase() === 'f') { if (o.onFind) { ev.preventDefault(); o.onFind(); } return; }
    if (mod && k === ';') { ev.preventDefault(); op(() => setVal(cur.r, cur.c, cols[cur.c].type === 'date' ? todayYmd() : shDisp(todayYmd()))); draw(); return; }
    if (mod && (k === '+' || k === '=')) { ev.preventDefault(); insertRow(); return; }
    if (mod && (k === '-' || k === '_')) { ev.preventDefault(); deleteRows(); return; }
    if (mod && ev.shiftKey && k.toLowerCase() === 'l') { ev.preventDefault(); filters = {}; sortC = null; sortDir = 0; shClosePops(); cur = { r: 0, c: cur.c }; anchor = { r: 0, c: cur.c }; draw(); flash('All filters and sorting cleared.'); return; }
    if (mod && k === 'Home') { ev.preventDefault(); goTo(0, 0, ev.shiftKey, true); return; }
    if (mod && k === 'End') { ev.preventDefault(); goTo(lastUsed(), cols.length - 1, ev.shiftKey, true); return; }
    if (k === ' ' && ev.shiftKey && !mod) { ev.preventDefault(); anchor = { r: cur.r, c: 0 }; cur = { r: cur.r, c: cols.length - 1 }; paint(false); return; }
    if (k === ' ' && mod) { ev.preventDefault(); anchor = { r: 0, c: cur.c }; cur = { r: view.length - 1, c: cur.c }; paint(false); return; }
    if (ev.altKey && k === 'ArrowDown') { ev.preventDefault(); if (cols[cur.c].type === 'date') startEdit(); else openList(); return; }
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
    if (k === 'Home') { ev.preventDefault(); goTo(cur.r, 0, ev.shiftKey); return; }
    if (k.length === 1 && !mod && !ev.altKey) { ev.preventDefault(); startEdit(k); return; }
  });
  host.addEventListener('copy', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); const s = sel(); flash('Copied — ' + (s.r1 - s.r0 + 1) + ' row(s) × ' + (s.c1 - s.c0 + 1) + ' column.'); });
  host.addEventListener('cut', ev => { if (editing) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', selText()); clearSel(); });
  host.addEventListener('paste', ev => { if (editing) return; const t = ev.clipboardData ? ev.clipboardData.getData('text') : ''; if (t === '') return; ev.preventDefault(); pasteText(t); });
  host.addEventListener('focusout', ev => { if (drawing || !editing) return; if (ev.target.classList && ev.target.classList.contains('sh-ed')) { if (calEl && ev.relatedTarget && calEl.contains(ev.relatedTarget)) return; commit(); draw(); } });
  if (keep && keep.scroll) keep.quiet = true;
  draw();
  const takeTouched = () => { const out = Array.from(touched.entries()).map(([row, keys]) => ({ row, keys })); touched.clear(); return out; };
  const removeRow = row => { touched.delete(row); undo.forEach(g => { for (let i = g.length - 1; i >= 0; i--) if (g[i].row === row) g.splice(i, 1); }); rows = rows.filter(x => x !== row); draw(); };
  const select = (row, key) => { const vi = view.indexOf(rows.indexOf(row)); const c = cols.findIndex(x => x.key === key); if (vi < 0 || c < 0) return; cur = { r: vi, c }; anchor = { r: vi, c }; paint(true); focusWrap(); };
  return { redraw: draw, rows: () => rows, focus: focusWrap, takeTouched, pending: () => touched.size > 0, removeRow, select, mark: touch };
}
function shClosePops() { const p = document.getElementById('shPop'); if (p) p.remove(); document.removeEventListener('mousedown', shOutside); }
const closeFilter = shClosePops;
function shOutside(ev) { if (!ev.target.closest('#shPop')) shClosePops(); }
function shResize(ev, host, cols, i, draw) {
  ev.preventDefault(); const x0 = ev.clientX, w0 = cols[i].w || 110;
  const mv = e => { cols[i].w = Math.max(44, w0 + (e.clientX - x0)); const th = host.querySelector('th.sh-let[data-c="' + i + '"]'); if (th) th.style.width = cols[i].w + 'px'; };
  const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); draw(); };
  document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
}
