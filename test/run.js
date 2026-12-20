'use strict';
// node test/run.js  -> runs every practice case through the real HTTP handler logic
const cases = require('./cases');
const handler = require('../api/context-war');

function call(body) {
  return new Promise(resolve => {
    const res = { headers: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { resolve(o); }, end() { resolve(null); } };
    handler({ method: 'POST', body }, res);
  });
}

function score(out, expect, ids) {
  const valid = out && ['eligible', 'ineligible', 'insufficient_info'].includes(out.decision) && Array.isArray(out.evidence) && out.evidence.length >= 1 && out.evidence.length <= 5 && new Set(out.evidence).size === out.evidence.length && out.evidence.every(i => ids.includes(i));
  if (!valid) return 0;
  const d = out.decision === expect.decision ? 40 : 0;
  if (!expect.evidence) return d;
  const match = out.evidence.filter(i => expect.evidence.includes(i)).length;
  return d + (120 * match) / (out.evidence.length + expect.evidence.length);
}

(async () => {
  let total = 0, fails = 0;
  for (const c of cases) {
    const out = await call(c.input);
    const s = score(out, c.expect, c.input.documents.map(d => d.id));
    total += s;
    const ok = s >= (c.expect.evidence ? 99.99 : 40);
    if (!ok) fails++;
    console.log((ok ? 'PASS ' : 'FAIL ') + c.name + '  score=' + s.toFixed(0) + (ok ? '' : '  got ' + JSON.stringify(out) + '  wanted ' + JSON.stringify(c.expect)));
  }
  console.log('\n' + (cases.length - fails) + '/' + cases.length + ' passed, average score ' + (total / cases.length).toFixed(1) + '/100');
  process.exit(fails ? 1 : 0);
})();
