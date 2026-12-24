// Every screen must have a section in ai-kb.md (the Ask Nexus help guide).
// Run: node tools/kb-check.js  — lists screens whose name is not in the guide; exit code 1 if any.
'use strict';
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
const kb = fs.readFileSync(path.join(root, 'ai-kb.md'), 'utf8').toLowerCase();
const nav = core.slice(core.indexOf('const NAV'), core.indexOf('const NAV_IC'));
const items = [...nav.matchAll(/\{ v: '([^']+)'(?:, p: '[^']*')?, l: '([^']+)'(?:, tl: '([^']+)')?/g)].map(m => ({ v: m[1], l: m[3] || m[2] }));
const aux = (core.match(/const AUX_LABEL = \{([^}]*)\}/) || ['', ''])[1];
[...aux.matchAll(/(\w+): '([^']+)'/g)].forEach(m => items.push({ v: m[1], l: m[2] }));
const seen = new Set(); const missing = [];
for (const i of items) { if (seen.has(i.v)) continue; seen.add(i.v); const l = i.l.toLowerCase().replace(/&amp;/g, '&'); if (!kb.includes(l)) missing.push(i.v + ' — ' + i.l); }
if (missing.length) { console.log('Screens missing from ai-kb.md (' + missing.length + '):\n  ' + missing.join('\n  ')); process.exit(1); }
console.log('ai-kb.md covers all ' + seen.size + ' screens.');
