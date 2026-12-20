'use strict';
const { analyze } = require('../lib/engine');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(200).json({ name: 'Papertrail', how: 'POST JSON {case_id, question, documents:[{id,text}]} to this URL' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  try {
    const r = analyze(body);
    const out = { case_id: body.case_id, decision: r.decision, evidence: r.evidence, reason: r.reason };
    if (body.debug) out.trace = r.trace;
    return res.status(200).json(out);
  } catch (e) {
    const docs = Array.isArray(body.documents) ? body.documents : [];
    const first = docs.find(d => d && typeof d.id === 'string');
    return res.status(200).json({ case_id: body.case_id, decision: 'insufficient_info', evidence: first ? [first.id] : [], reason: 'Internal error, safe fallback.' });
  }
};
