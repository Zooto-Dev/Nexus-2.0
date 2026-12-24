/* Nexus 2.0 — Form Builder (Operations › Form Builder).
   Design a form like a Google Form (and a bit more: conditions, number limits, photos, rating, sections),
   attach it to a checklist task, and the doer finishes that task by filling and submitting the form.
   Collections: forms { id, title, desc, fields[], active }, form_responses { id, form_id, task_id, ymd, answers{}, by, at }. */
'use strict';
const FRM_TYPES = [
  ['short', 'Short answer'], ['long', 'Paragraph'], ['number', 'Number'], ['date', 'Date'], ['time', 'Time'],
  ['select', 'Dropdown'], ['radio', 'Multiple choice'], ['check', 'Checkboxes'], ['yesno', 'Yes / No'],
  ['rating', 'Rating (1–5)'], ['photo', 'Photo'], ['file', 'File (PDF)'], ['jc', 'Job card'], ['sumcheck', 'Total check'], ['section', 'Section heading']];
const FRM_NOANS = ['section', 'sumcheck'];
const fbJcList = () => Store.all('job_cards').filter(j => j.no && !j.cancelled).map(j => j.no).sort().reverse();
const fbTypeL = t => (FRM_TYPES.find(x => x[0] === t) || [t, t])[1];
const fbHasOpts = t => ['select', 'radio', 'check'].includes(t);
const FRM_UI = { tab: 'forms', edit: null, draft: null, resp: '', q: '' };
function fbCanDesign() { return isSuperAdmin() || can('checklist', 'edit'); }
function fbForms(all) { return Store.all('forms').filter(f => all || f.active !== false).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''))); }
function fbBlankField(type) { return { id: 'f' + uid().slice(-7), type: type || 'short', label: type === 'sumcheck' ? 'Quantity check' : '', help: '', w: 'full', parts: [], target: '', req: !FRM_NOANS.includes(type), options: fbHasOpts(type) ? ['Option 1', 'Option 2'] : [], min: '', max: '', show_if: null }; }

/* ---------- filling a form (used by the checklist "Done" and by the Preview) ---------- */
// fields that are shown for the answers so far: a field with "show only if" waits for that answer
function fbVisible(f, ans) {
  if (!f.show_if || !f.show_if.field) return true;
  const v = ans[f.show_if.field]; const want = String(f.show_if.value || '');
  const hit = Array.isArray(v) ? v.includes(want) : String(v == null ? '' : v) === want;
  if (f.show_if.op === 'not') return (v != null && v !== '' && !(Array.isArray(v) && !v.length)) && !hit;
  return hit;
}
// a total check: the parts added up must equal the target number
function fbSumState(f, ans) {
  const parts = (f.parts || []).map(id => ans[id]); const t = ans[f.target];
  const filled = parts.some(x => x !== '' && x != null) && t !== '' && t != null;
  const sum = Math.round(parts.reduce((a, x) => a + num(x), 0) * 1000) / 1000;
  return { filled, sum, target: num(t), ok: !filled || sum === num(t) };
}
function fbFieldHtml(f, val) {
  const id = 'fbq_' + f.id, req = f.req ? ' <span class="late-txt">*</span>' : '';
  const head = '<div class="fbq-l">' + esc(f.label || 'Untitled question') + req + '</div>' + (f.help ? '<div class="fbq-h">' + esc(f.help) + '</div>' : '');
  const wc = ' fbw-' + (f.w || 'full');
  if (f.type === 'sumcheck') return '<div class="fbq fbq-sum' + wc + '" data-fq="' + f.id + '" data-sum="' + f.id + '"><div class="fbq-sumh"><span>' + esc(f.label || 'Quantity check') + '</span><span class="fbq-chip" data-sumchip></span></div><div class="fbq-sumv" data-sumv>—</div><div class="fbq-h" data-sumf></div></div>';
  if (f.type === 'section') return '<div class="fbq fbq-sec" data-fq="' + f.id + '"><div class="fbq-st">' + esc(f.label || 'Section') + '</div>' + (f.help ? '<div class="fbq-h">' + esc(f.help) + '</div>' : '') + '</div>';
  let inp = '';
  const v = val == null ? '' : val;
  if (f.type === 'short') inp = '<input id="' + id + '" data-fi="' + f.id + '" value="' + esc(v) + '">';
  else if (f.type === 'long') inp = '<textarea id="' + id + '" data-fi="' + f.id + '" rows="3">' + esc(v) + '</textarea>';
  else if (f.type === 'number') inp = '<input id="' + id + '" data-fi="' + f.id + '" type="number" step="any"' + (f.min !== '' && f.min != null ? ' min="' + esc(f.min) + '"' : '') + (f.max !== '' && f.max != null ? ' max="' + esc(f.max) + '"' : '') + ' value="' + esc(v) + '">';
  else if (f.type === 'date') inp = '<input id="' + id + '" data-fi="' + f.id + '" type="date" value="' + esc(v) + '">';
  else if (f.type === 'time') inp = '<input id="' + id + '" data-fi="' + f.id + '" type="time" value="' + esc(v) + '">';
  else if (f.type === 'select') inp = '<select id="' + id + '" data-fi="' + f.id + '"><option value="">Choose…</option>' + (f.options || []).map(o => '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
  else if (f.type === 'radio' || f.type === 'yesno') inp = '<div class="fbq-opts' + ((f.type === 'yesno' || ((f.options || []).length <= 4 && (f.options || []).every(x => String(x).length <= 14))) ? ' row' : '') + '">' + (f.type === 'yesno' ? ['Yes', 'No'] : f.options || []).map(o => '<label class="fbq-o"><input type="radio" name="' + id + '" data-fi="' + f.id + '" value="' + esc(o) + '"' + (o === v ? ' checked' : '') + '>' + esc(o) + '</label>').join('') + '</div>';
  else if (f.type === 'check') inp = '<div class="fbq-opts">' + (f.options || []).map(o => '<label class="fbq-o"><input type="checkbox" data-fi="' + f.id + '" value="' + esc(o) + '"' + ((Array.isArray(v) && v.includes(o)) ? ' checked' : '') + '>' + esc(o) + '</label>').join('') + '</div>';
  else if (f.type === 'rating') inp = '<div class="fbq-rate">' + [1, 2, 3, 4, 5].map(n => '<label><input type="radio" name="' + id + '" data-fi="' + f.id + '" value="' + n + '"' + (String(v) === String(n) ? ' checked' : '') + '><span>' + n + '</span></label>').join('') + '</div>';
  else if (f.type === 'photo') inp = '<input type="file" accept="image/*" capture="environment" data-ff="' + f.id + '"><div class="fbq-files" data-fl="' + f.id + '"></div>';
  else if (f.type === 'jc') inp = '<input id="' + id + '" data-fi="' + f.id + '" list="fbJcDl" placeholder="Type or pick a job card" value="' + esc(v) + '">';
  else if (f.type === 'file') inp = '<input type="file" accept="application/pdf,image/*" data-ff="' + f.id + '"><div class="fbq-files" data-fl="' + f.id + '"></div>';
  return '<div class="fbq' + wc + '" data-fq="' + f.id + '">' + head + inp + '</div>';
}
// opens the form; onSubmit(answers) returns '' to close or a message to show
function fbFillDialog(form, title, onSubmit, opts) {
  opts = opts || {};
  const ans = {}; const fields = form.fields || [];
  const old = $('#fbDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'fbDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg fb-dlg"><div class="dlg-h">' + esc(title || form.title) + '</div><div class="fb-fill">' +
    (form.desc ? '<div class="fb-desc">' + esc(form.desc) + '</div>' : '') + '<div class="fb-grid">' + fields.map(f => fbFieldHtml(f, '')).join('') + '</div>' +
    (fields.some(f => f.type === 'jc') ? '<datalist id="fbJcDl">' + fbJcList().slice(0, 800).map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' : '') + '</div>' +
    '<div class="dlg-f"><span id="fbMsg" class="small late-txt"></span><span class="grow"></span>' + (opts.extra || '') + '<button class="btn" data-x>' + (opts.preview ? 'Close' : 'Cancel') + '</button>' + (opts.preview ? '' : '<button class="btn primary" data-ok>Submit</button>') + '</div></div>';
  document.body.appendChild(d);
  const read = () => {
    fields.forEach(f => {
      if (f.type === 'check') ans[f.id] = $$('[data-fi="' + f.id + '"]', d).filter(x => x.checked).map(x => x.value);
      else if (['radio', 'yesno', 'rating'].includes(f.type)) { const x = $$('[data-fi="' + f.id + '"]', d).find(y => y.checked); ans[f.id] = x ? x.value : ''; }
      else if (!['photo', 'file'].concat(FRM_NOANS).includes(f.type)) { const x = $('[data-fi="' + f.id + '"]', d); ans[f.id] = x ? x.value.trim() : ''; }
    });
  };
  const byId = id => fields.find(x => x.id === id) || {};
  const paint = () => { read(); fields.forEach(f => { const q = $('[data-fq="' + f.id + '"]', d); if (!q) return; q.style.display = fbVisible(f, ans) ? '' : 'none';
    if (f.type === 'sumcheck') { const st = fbSumState(f, ans); const chip = $('[data-sumchip]', q);
      $('[data-sumv]', q).textContent = st.filled ? st.sum + ' / ' + st.target : '—';
      $('[data-sumf]', q).textContent = (f.parts || []).map(id => byId(id).label || '?').join(' + ') + ' = ' + (byId(f.target).label || '?');
      chip.textContent = !st.filled ? '' : st.ok ? 'Matches' : 'Check quantities'; chip.className = 'fbq-chip' + (!st.filled ? '' : st.ok ? ' ok' : ' bad'); } }); };
  d.addEventListener('input', paint); d.addEventListener('change', ev => {
    const inp = ev.target.closest('[data-ff]'); if (inp && inp.files && inp.files[0]) {
      const fid = inp.dataset.ff, file = inp.files[0]; const box = $('[data-fl="' + fid + '"]', d);
      const add = src => { if (!src) return; ans[fid] = (ans[fid] || []).concat([{ name: file.name, src }]); box.innerHTML = ans[fid].map(x => '<span class="chip">' + esc(x.name) + '</span>').join(' '); inp.value = ''; };
      if (/^image\//.test(file.type) && typeof readImg === 'function') readImg(file, add);
      else { if (file.size > 1.5e6) { $('#fbMsg', d).textContent = 'File is too large (max 1.5 MB).'; inp.value = ''; return; } const fr = new FileReader(); fr.onload = () => add(fr.result); fr.readAsDataURL(file); }
    }
    paint();
  });
  paint();
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-x]') || ev.target === d) { d.remove(); return; }
    if (!ev.target.closest('[data-ok]')) return;
    read();
    for (const f of fields) {
      if (f.type === 'sumcheck') { if (fbVisible(f, ans)) { const st = fbSumState(f, ans); if (st.filled && !st.ok) { $('#fbMsg', d).textContent = (f.label || 'Total check') + ': ' + st.sum + ' does not equal ' + st.target; return; } } continue; }
      if (f.type === 'section' || !fbVisible(f, ans)) continue;
      const v = ans[f.id]; const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
      if (f.req && empty) { $('#fbMsg', d).textContent = 'Answer: ' + (f.label || 'question'); const q = $('[data-fq="' + f.id + '"]', d); if (q) q.scrollIntoView({ block: 'center' }); return; }
      if (f.type === 'jc' && !empty && !fbJcList().some(n => norm(n) === norm(v))) { $('#fbMsg', d).textContent = (f.label || 'Job card') + ': ' + v + ' is not a job card'; return; }
      if (f.type === 'number' && !empty) { const n = num(v); if (f.min !== '' && f.min != null && n < num(f.min)) { $('#fbMsg', d).textContent = (f.label || 'Number') + ': at least ' + f.min; return; } if (f.max !== '' && f.max != null && n > num(f.max)) { $('#fbMsg', d).textContent = (f.label || 'Number') + ': at most ' + f.max; return; } }
    }
    const out = {}; fields.forEach(f => { if (!FRM_NOANS.includes(f.type) && fbVisible(f, ans)) out[f.id] = ans[f.id] == null ? '' : ans[f.id]; });
    const r = onSubmit(out); if (r) { $('#fbMsg', d).textContent = r; return; } d.remove();
  });
  return d;
}
const fbAnsText = (f, v) => v == null || v === '' ? '' : Array.isArray(v) ? (['photo', 'file'].includes(f.type) ? v.length + ' file(s)' : v.join(', ')) : String(v);

/* ---------- the screen ---------- */
VIEWS.forms = {
  mod: 'checklist', render() {
    const des = fbCanDesign();
    const tabs = [{ v: 'forms', l: 'Forms' }].concat(FRM_UI.edit ? [{ v: 'edit', l: FRM_UI.draft && FRM_UI.draft.title ? 'Edit · ' + FRM_UI.draft.title : 'New form' }] : []).concat([{ v: 'resp', l: 'Responses' }]);
    let h = '<div class="toolbar">' + seg('fbTab', tabs, FRM_UI.tab) + '<span class="grow"></span>' + (des && FRM_UI.tab === 'forms' ? '<button class="btn primary" data-act="fb-new">+ New form</button>' : '') + '</div>';
    if (FRM_UI.tab === 'edit' && FRM_UI.draft) h += fbEditorHtml();
    else if (FRM_UI.tab === 'resp') h += fbRespHtml();
    else h += fbListHtml(des);
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'fbTab') { FRM_UI.tab = e.detail; VIEWS.forms.render(); } });
    if (FRM_UI.tab === 'edit') fbBindEditor();
    const rs = $('#fbRespSel'); if (rs) rs.addEventListener('change', () => { FRM_UI.resp = rs.value; VIEWS.forms.render(); });
  }
};
function fbListHtml(des) {
  const forms = fbForms(true); const resp = Store.all('form_responses');
  const tasks = Store.all('checklist').filter(t => t.form_id);
  return '<div class="tbl-wrap"><table><tr><th>Form</th><th>Questions</th><th>Used by tasks</th><th>Responses</th><th>Last response</th><th>Status</th><th>Created by</th><th></th></tr>' +
    (forms.length ? forms.map(f => { const R = resp.filter(r => r.form_id === f.id); const last = R.map(r => r.at).sort().pop(); const T = tasks.filter(t => t.form_id === f.id);
      return '<tr><td><b>' + esc(f.title || '') + '</b></td><td class="num">' + (f.fields || []).filter(x => !FRM_NOANS.includes(x.type)).length + '</td><td>' + esc(T.map(t => t.title + ' (' + t.doer + ')').join(', ')) + '</td><td class="num">' + R.length + '</td><td class="nowrap">' + (last ? fmtDT(last) : '') + '</td>' +
        '<td><span class="st ' + (f.active === false ? 'Closed">Off' : 'Done">Active') + '</span></td><td>' + esc(f.created_by || '') + '</td><td class="nowrap right">' +
        '<button class="btn sm" data-act="fb-preview" data-id="' + esc(f.id) + '">Preview</button> ' + (R.length ? '<button class="btn sm" data-act="fb-resp" data-id="' + esc(f.id) + '">Responses</button> ' : '') +
        (des ? '<button class="btn sm" data-act="fb-edit" data-id="' + esc(f.id) + '">Edit</button> <button class="btn sm" data-act="fb-copy" data-id="' + esc(f.id) + '">Copy</button> <button class="btn sm" data-act="fb-onoff" data-id="' + esc(f.id) + '">' + (f.active === false ? 'Turn on' : 'Turn off') + '</button>' : '') + '</td></tr>'; }).join('')
      : '<tr><td colspan="8" class="empty">No forms yet' + (des ? ' — press + New form' : '') + '</td></tr>') + '</table></div>';
}
function fbEditorHtml() {
  const F = FRM_UI.draft;
  const opts = (f) => ['select', 'radio', 'check'].includes(f.type) ? '<label class="fbe-w">Options <span class="muted small">(one per line)</span><textarea data-fe="options" rows="3">' + esc((f.options || []).join('\n')) + '</textarea></label>' : '';
  const nums = (f) => f.type === 'number' ? '<label class="fbe-n">Min<input data-fe="min" type="number" step="any" value="' + esc(f.min) + '"></label><label class="fbe-n">Max<input data-fe="max" type="number" step="any" value="' + esc(f.max) + '"></label>' : '';
  const prev = (i) => F.fields.slice(0, i).filter(x => ['select', 'radio', 'yesno', 'check'].includes(x.type));
  const numsAll = F.fields.filter(x => x.type === 'number');
  const sumc = (f) => f.type !== 'sumcheck' ? '' : !numsAll.length ? '<div class="fbe-cond">Add Number questions first, then pick them here.</div>' :
    '<div class="fbe-cond">Add up <span class="fbe-parts">' + numsAll.map(x => '<label class="chip"><input type="checkbox" data-fe="part" value="' + x.id + '"' + ((f.parts || []).includes(x.id) ? ' checked' : '') + '>' + esc(x.label || 'Untitled') + '</label>').join('') + '</span> must equal <select data-fe="target"><option value="">— choose —</option>' +
    numsAll.map(x => '<option value="' + x.id + '"' + (f.target === x.id ? ' selected' : '') + '>' + esc(x.label || 'Untitled') + '</option>').join('') + '</select> <span class="muted small">(the form will not submit until it matches)</span></div>';
  const width = (f) => f.type === 'section' ? '' : '<select data-fe="w" title="Width">' + [['full', 'Full width'], ['half', 'Half (2 in a row)'], ['third', 'Third (3 in a row)']].map(([v, l]) => '<option value="' + v + '"' + ((f.w || 'full') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  const cond = (f, i) => { const P = prev(i); if (!P.length || f.type === 'section') return ''; const src = P.find(x => f.show_if && x.id === f.show_if.field);
    const vals = src ? (src.type === 'yesno' ? ['Yes', 'No'] : src.options || []) : [];
    return '<div class="fbe-cond">Show only if <select data-fe="if_field"><option value="">— always show —</option>' + P.map(x => '<option value="' + x.id + '"' + (src && src.id === x.id ? ' selected' : '') + '>' + esc(x.label || 'Untitled') + '</option>').join('') + '</select>' +
      (src ? ' <select data-fe="if_op"><option value="is">is</option><option value="not"' + (f.show_if && f.show_if.op === 'not' ? ' selected' : '') + '>is not</option></select> <select data-fe="if_value">' + vals.map(v => '<option' + (f.show_if && f.show_if.value === v ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>' : '') + '</div>'; };
  const card = (f, i) => '<div class="fbe-card' + (f.type === 'section' ? ' sec' : '') + '" data-fx="' + i + '"><div class="fbe-top"><span class="fbe-no">' + (i + 1) + '</span>' +
    '<input class="fbe-label" data-fe="label" placeholder="' + (f.type === 'section' ? 'Section title' : 'Question') + '" value="' + esc(f.label) + '">' +
    '<select data-fe="type">' + FRM_TYPES.map(([v, l]) => '<option value="' + v + '"' + (v === f.type ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<input class="fbe-help" data-fe="help" placeholder="' + (f.type === 'section' ? 'Description (optional)' : 'Help text (optional)') + '" value="' + esc(f.help) + '">' +
    '<div class="fbe-row">' + opts(f) + nums(f) + '</div>' + sumc(f) + cond(f, i) +
    '<div class="fbe-act">' + (FRM_NOANS.includes(f.type) ? '' : '<label class="chip"><input type="checkbox" data-fe="req"' + (f.req ? ' checked' : '') + '> Required</label>') + width(f) + '<span class="grow"></span>' +
    '<button class="btn sm" data-fb="up" title="Move up">↑</button><button class="btn sm" data-fb="down" title="Move down">↓</button><button class="btn sm" data-fb="dup">Duplicate</button><button class="btn sm danger" data-fb="del">Delete</button></div></div>';
  return '<div class="fbe"><div class="fbe-main"><div class="fbe-head"><input id="fbTitle" class="fbe-title" placeholder="Form title" value="' + esc(F.title || '') + '"><textarea id="fbDesc" rows="2" placeholder="Form description (optional)">' + esc(F.desc || '') + '</textarea></div>' +
    F.fields.map(card).join('') +
    '<div class="fbe-add"><span class="muted small">Add:</span>' + FRM_TYPES.map(([v, l]) => '<button class="btn sm" data-fbadd="' + v + '">' + l + '</button>').join('') + '</div>' +
    '<div class="toolbar"><button class="btn primary" data-act="fb-save">Save form</button><button class="btn" data-act="fb-preview-draft">Preview</button><button class="btn" data-act="fb-cancel">Cancel</button><span id="fbEdMsg" class="small late-txt"></span></div></div></div>';
}
function fbReadEditor() {
  const F = FRM_UI.draft; if (!F) return;
  const t = $('#fbTitle'); if (t) F.title = t.value; const ds = $('#fbDesc'); if (ds) F.desc = ds.value;
  $$('.fbe-card').forEach(c => { const f = F.fields[+c.dataset.fx]; if (!f) return; const g = k => $('[data-fe="' + k + '"]', c);
    f.label = g('label').value; f.help = g('help').value; if (g('req')) f.req = g('req').checked;
    if (g('options')) f.options = g('options').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (g('min')) { f.min = g('min').value; f.max = g('max').value; }
    if (g('w')) f.w = g('w').value;
    if (f.type === 'sumcheck') { f.parts = $$('[data-fe="part"]', c).filter(x => x.checked).map(x => x.value); if (g('target')) f.target = g('target').value; }
    if (g('if_field')) { const fld = g('if_field').value; f.show_if = fld ? { field: fld, op: g('if_op') ? g('if_op').value : 'is', value: g('if_value') ? g('if_value').value : '' } : null; } });
}
function fbBindEditor() {
  const m = $('#main');
  m.addEventListener('change', ev => { const s = ev.target.closest('[data-fe="type"], [data-fe="if_field"]'); if (!s) return; fbReadEditor(); const c = s.closest('.fbe-card'); const f = FRM_UI.draft.fields[+c.dataset.fx];
    if (s.dataset.fe === 'type') { f.type = s.value; if (fbHasOpts(f.type) && !(f.options || []).length) f.options = ['Option 1', 'Option 2']; if (FRM_NOANS.includes(f.type)) f.req = false; if (f.type === 'sumcheck' && !f.label) f.label = 'Quantity check'; }
    VIEWS.forms.render(); });
  m.addEventListener('click', ev => {
    const add = ev.target.closest('[data-fbadd]'); const b = ev.target.closest('[data-fb]'); if (!add && !b) return;
    fbReadEditor(); const L = FRM_UI.draft.fields;
    if (add) L.push(fbBlankField(add.dataset.fbadd));
    else { const i = +b.closest('.fbe-card').dataset.fx; const op = b.dataset.fb;
      if (op === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
      if (op === 'down' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
      if (op === 'dup') L.splice(i + 1, 0, Object.assign(clone(L[i]), { id: 'f' + uid().slice(-7), show_if: L[i].show_if ? clone(L[i].show_if) : null }));
      if (op === 'del') { const gone = L[i].id; L.splice(i, 1); L.forEach(f => { if (f.show_if && f.show_if.field === gone) f.show_if = null; if (f.parts) f.parts = f.parts.filter(x => x !== gone); if (f.target === gone) f.target = ''; }); } }
    VIEWS.forms.render(); if (add) { const cs = $$('.fbe-card'); const last = cs[cs.length - 1]; if (last) { last.scrollIntoView({ block: 'center' }); const i = $('.fbe-label', last); if (i) i.focus(); } }
  });
}
ACTIONS['fb-new'] = () => { if (!fbCanDesign()) return; FRM_UI.draft = { id: '', title: '', desc: '', fields: [fbBlankField('short')] }; FRM_UI.edit = 'new'; FRM_UI.tab = 'edit'; VIEWS.forms.render(); };
ACTIONS['fb-edit'] = el => { const f = Store.get('forms', el.dataset.id); if (!f || !fbCanDesign()) return; FRM_UI.draft = clone(f); FRM_UI.draft.fields = FRM_UI.draft.fields || []; FRM_UI.edit = f.id; FRM_UI.tab = 'edit'; VIEWS.forms.render(); };
ACTIONS['fb-copy'] = el => { const f = Store.get('forms', el.dataset.id); if (!f || !fbCanDesign()) return; FRM_UI.draft = Object.assign(clone(f), { id: '', title: (f.title || '') + ' (copy)' }); FRM_UI.edit = 'new'; FRM_UI.tab = 'edit'; VIEWS.forms.render(); };
ACTIONS['fb-cancel'] = () => { FRM_UI.draft = null; FRM_UI.edit = null; FRM_UI.tab = 'forms'; VIEWS.forms.render(); };
ACTIONS['fb-save'] = () => {
  if (!fbCanDesign()) return; fbReadEditor(); const F = FRM_UI.draft; const msg = t => { $('#fbEdMsg').textContent = t; };
  if (!String(F.title || '').trim()) return msg('Give the form a title.');
  const qs = F.fields.filter(f => f.type !== 'section');
  const sc = qs.find(f => f.type === 'sumcheck' && (!(f.parts || []).length || !f.target)); if (sc) return msg('"' + (sc.label || 'Total check') + '": tick the numbers to add up and choose what they must equal.'); if (!qs.length) return msg('Add at least one question.');
  const bad = qs.find(f => !String(f.label || '').trim()); if (bad) return msg('Every question needs its text (question ' + (F.fields.indexOf(bad) + 1) + ').');
  const noOpt = qs.find(f => fbHasOpts(f.type) && (f.options || []).length < 1); if (noOpt) return msg('"' + noOpt.label + '" needs its options.');
  if (fbForms(true).some(x => x.id !== F.id && norm(x.title) === norm(F.title))) return msg('A form with this title already exists.');
  const isNew = !F.id; const rec = Object.assign(isNew ? { id: uid(), active: true, created_by: ME.name, created_at: nowIso() } : Store.get('forms', F.id) || {}, { title: F.title.trim(), desc: (F.desc || '').trim(), fields: F.fields });
  Store.put('forms', rec); audit(isNew ? 'form.create' : 'form.edit', rec.title, qs.length + ' question(s)');
  FRM_UI.draft = null; FRM_UI.edit = null; FRM_UI.tab = 'forms'; flash('Form saved: <b>' + esc(rec.title) + '</b>. Attach it to a checklist task in Task › Checklist (Form to fill).'); VIEWS.forms.render();
};
ACTIONS['fb-onoff'] = el => { const f = Store.get('forms', el.dataset.id); if (!f || !fbCanDesign()) return; f.active = f.active === false; Store.put('forms', f); audit('form.' + (f.active ? 'on' : 'off'), f.title, ''); VIEWS.forms.render(); };
ACTIONS['fb-preview'] = el => { const f = Store.get('forms', el.dataset.id); if (f) fbFillDialog(f, 'Preview · ' + f.title, () => '', { preview: true }); };
ACTIONS['fb-preview-draft'] = () => { fbReadEditor(); fbFillDialog(FRM_UI.draft, 'Preview · ' + (FRM_UI.draft.title || 'New form'), () => '', { preview: true }); };
ACTIONS['fb-resp'] = el => { FRM_UI.resp = el.dataset.id; FRM_UI.tab = 'resp'; VIEWS.forms.render(); };

/* ---------- responses: one row per submission, one column per question ---------- */
function fbRespHtml() {
  const forms = fbForms(true); if (!FRM_UI.resp && forms[0]) FRM_UI.resp = forms[0].id;
  const f = Store.get('forms', FRM_UI.resp);
  let h = '<div class="toolbar"><select id="fbRespSel">' + forms.map(x => '<option value="' + esc(x.id) + '"' + (x.id === FRM_UI.resp ? ' selected' : '') + '>' + esc(x.title) + '</option>').join('') + '</select>' + (f ? '<span class="grow"></span><button class="btn" data-act="fb-csv">Export CSV</button>' : '') + '</div>';
  if (!f) return h + '<div class="panel empty">No forms yet</div>';
  const Q = (f.fields || []).filter(x => !FRM_NOANS.includes(x.type));
  const R = Store.all('form_responses').filter(r => r.form_id === f.id).sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
  return h + '<div class="tbl-wrap"><table><tr><th>Submitted</th><th>By</th><th>Task</th><th>Task date</th>' + Q.map(q => '<th>' + esc(q.label) + '</th>').join('') + '</tr>' +
    (R.length ? R.map(r => '<tr><td class="nowrap">' + fmtDT(r.at) + '</td><td><b>' + esc(r.by || '') + '</b></td><td>' + esc(r.task || '') + '</td><td class="nowrap">' + (r.ymd ? fmtD(r.ymd) : '') + '</td>' +
      Q.map(q => { const v = (r.answers || {})[q.id]; return '<td>' + (['photo', 'file'].includes(q.type) && Array.isArray(v) && v.length ? '<a data-act="fb-files" data-r="' + esc(r.id) + '" data-q="' + esc(q.id) + '">' + v.length + ' file(s)</a>' : esc(fbAnsText(q, v))) + '</td>'; }).join('') + '</tr>').join('')
      : '<tr><td colspan="' + (4 + Q.length) + '" class="empty">No responses yet</td></tr>') + '</table></div>';
}
ACTIONS['fb-files'] = el => { const r = Store.get('form_responses', el.dataset.r); const v = r && (r.answers || {})[el.dataset.q]; if (Array.isArray(v) && v.length) nxView(v.map(x => x.src)); };
ACTIONS['fb-csv'] = () => {
  const f = Store.get('forms', FRM_UI.resp); if (!f) return; const Q = (f.fields || []).filter(x => !FRM_NOANS.includes(x.type));
  const R = Store.all('form_responses').filter(r => r.form_id === f.id).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
  downloadCsv('form-' + String(f.title).replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + todayYmd() + '.csv', [['Submitted', 'By', 'Task', 'Task date'].concat(Q.map(q => q.label))]
    .concat(R.map(r => [fmtDT(r.at), r.by || '', r.task || '', r.ymd ? fmtD(r.ymd) : ''].concat(Q.map(q => fbAnsText(q, (r.answers || {})[q.id]))))));
};

/* ---------- checklist: a task with a form is finished by submitting the form ---------- */
function fbForTask(t, ymd) {
  const f = Store.get('forms', t.form_id); if (!f) { flash('The form of this task was removed — ask Admin / MIS.', 'err'); return; }
  fbFillDialog(f, f.title + ' · ' + t.title + ' · ' + fmtD(ymd), ans => {
    const at = nowIso(); const rid = uid();
    Store.put('form_responses', { id: rid, form_id: f.id, form_title: f.title, task_id: t.id, task: t.title, ymd, doer: t.doer, answers: ans, by: ME.name, at });
    t.done = t.done || {}; t.done[clDoneKey(t, ymd)] = { at, by: ME.name, remark: 'Form submitted', form_resp: rid };
    t.done_at = at; clPin(t); Store.put('checklist', t);
    audit('checklist.done', t.title, t.doer + ' · ' + ymd + ' · form "' + f.title + '" submitted');
    flash('Submitted. <b>' + esc(t.title) + '</b> is done.'); renderNav(); route(); return '';
  });
}
