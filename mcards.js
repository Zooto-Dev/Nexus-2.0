/* Nexus 2.0 — phone view: long tables become cards (one card per row, each cell as "Column: value"),
   so nothing has to be scrolled sideways. Labels come from the table's own header row. Left as tables: key-value
   tables (jckv / kv), the Excel-style sheets (sh), tables with merged rows, and tables marked no-card. */
'use strict';
const MC_W = 700;
function mcCardify(root) {
  if (!root || window.innerWidth > MC_W) return;
  root.querySelectorAll('table').forEach(t => {
    if (t.dataset.mc || /\b(jckv|kv|sh|no-card|pb-tot)\b/.test(t.className) || t.closest('.sh-wrap, .no-card') || (t.parentElement && t.parentElement.closest('table'))) return;
    const rows = Array.from(t.rows); if (rows.length < 2) return;
    const hr = rows.find(r => r.querySelector('th') && !r.querySelector('td')); if (!hr) return;
    if (t.querySelector('td[rowspan]:not([rowspan="1"]), th[rowspan]:not([rowspan="1"])')) return;
    const heads = []; Array.from(hr.cells).forEach(c => { const n = c.colSpan || 1; for (let i = 0; i < n; i++) heads.push(String(c.textContent || '').replace(/\s+/g, ' ').trim()); });
    if (heads.length < 3) return;
    rows.forEach(r => {
      if (r === hr || r.querySelector('th') && !r.querySelector('td')) { r.classList.add('mc-head'); return; }
      let i = 0; Array.from(r.cells).forEach(c => { const lab = heads[i] || ''; if (lab && !c.hasAttribute('data-l')) c.setAttribute('data-l', lab); if (!lab) c.classList.add('mc-nol'); if ((c.colSpan || 1) > 2) c.classList.add('mc-wide');
        // the value sits in one box on the right, however many pieces the cell has
        if (lab && (c.colSpan || 1) <= 2 && !c.querySelector(':scope > .mc-v')) { const v = document.createElement('span'); v.className = 'mc-v'; while (c.firstChild) v.appendChild(c.firstChild); c.appendChild(v); }
        // long text, boxes to type in and rows of buttons take the full width of the card
        const txt = String(c.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length > 24 || c.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea') || c.querySelectorAll('.btn, button').length > 1) c.classList.add('mc-long');
        if (!txt && !c.querySelector('input, select, textarea, img, button, svg')) c.classList.add('mc-empty');
        i += c.colSpan || 1; });
      if (r.cells.length === 1) r.classList.add('mc-one');
    });
    t.dataset.mc = '1'; t.classList.add('mcards');
  });
}
// every screen and every popup, as they are drawn
(function () {
  const run = () => { const m = document.getElementById('main'); if (m) mcCardify(m); document.querySelectorAll('.dlg').forEach(mcCardify); };
  new MutationObserver(muts => { if (window.innerWidth > MC_W) return; if (muts.some(m => Array.from(m.addedNodes).some(n => n.nodeType === 1 && (n.id === 'main' || n.tagName === 'TABLE' || n.querySelector && n.querySelector('table'))))) { clearTimeout(run.t); run.t = setTimeout(run, 30); } })
    .observe(document.body, { childList: true, subtree: true });
  let w = window.innerWidth; window.addEventListener('resize', () => { if ((w > MC_W) !== (window.innerWidth > MC_W) && typeof route === 'function') { w = window.innerWidth; route(); } });
  document.addEventListener('DOMContentLoaded', run);
})();
