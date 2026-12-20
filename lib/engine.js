'use strict';

// Papertrail engine: decides eligibility from a policy packet and picks the
// smallest set of records that proves the answer. Plain rules, no network,
// no API key, so it is fast and gives the same answer every time.

const METRICS = [
  { key: 'cgpa', re: /\b(?:cgpa|gpa)\b/i },
  { key: 'backlogs', re: /\b(?:backlogs?|arrears?)\b/i },
  { key: 'attendance', re: /\battendance\b/i },
  { key: 'tenth', re: /\b(?:10th|tenth|ssc)\b/i },
  { key: 'twelfth', re: /\b(?:12th|twelfth|hsc|intermediate)\b/i },
  { key: 'internships', re: /\binternships?\b/i },
  { key: 'certifications', re: /\bcertifications?\b/i },
  { key: 'projects', re: /\bprojects?\b/i },
  { key: 'percentage', re: /\b(?:percentage|aggregate|marks)\b|%/i },
];

const NUM = '(\\d+(?:\\.\\d+)?)';
const SPLIT = /\.(?!\d)|(?<!\d)\.|[;,]|\band\b|\bwith\b|\bplus\b/i;

const OP_PATTERNS = [
  { op: '>=', re: new RegExp('(?:at least|minimum(?: of)?|min\\.?|no less than|not less than|not below|>=|≥)[^0-9]{0,14}?' + NUM, 'i') },
  { op: '<=', re: new RegExp('(?:at most|maximum(?: of)?|max\\.?|no more than|not more than|not above|up to|<=|≤)[^0-9]{0,14}?' + NUM, 'i') },
  { op: '>', re: new RegExp('(?:more than|greater than|above|over|exceeding|>)[^0-9]{0,14}?' + NUM, 'i') },
  { op: '<', re: new RegExp('(?:less than|below|under|fewer than|<)[^0-9]{0,14}?' + NUM, 'i') },
  { op: '>=', re: new RegExp(NUM + '\\s*%?\\s*(?:or above|or more|and above|or higher|or greater|\\+|minimum)', 'i') },
  { op: '<=', re: new RegExp(NUM + '\\s*%?\\s*(?:or below|or less|and below|or lower|maximum)', 'i') },
];

const ZERO_BACKLOG = /\b(?:zero|no|nil|without|0)\s+(?:active\s+|current\s+|pending\s+|standing\s+)*(?:backlogs?|arrears?)\b|backlog[- ]free|not have any (?:active\s+)?(?:backlogs?|arrears?)|cleared (?:all )?(?:his |her |their )?(?:backlogs?|arrears?)|all (?:backlogs?|arrears?) (?:are |were |have been )?cleared/i;

const DRAFT = /\bdraft\b|\bproposed\b|\btentative\b|\bsuperseded\b|\boutdated\b|\bold policy\b|\bprevious (?:version|policy)\b|\bwithdrawn\b|\brescinded\b|\bobsolete\b|no longer (?:valid|in force|applicable|applies)/i;
const WEAK_SOURCE = /\b(?:message|senior|friend|whatsapp|rumou?r|heard|forwarded|unverified|self[- ]reported|gossip|group chat|social media|tweet|hearsay|alumni|classmate|someone said|told me|claims?|claimed)\b/i;
const STRONG_WEAK = /rumou?r|hearsay|unverified|senior|friend|whatsapp|gossip|classmate|forwarded|group chat|social media|alumni/i;
const OFFICIAL_SOURCE = /\bofficial\b|registrar|exam cell|controller of examinations|placement (?:cell|office)|university|transcript|grade card|marksheet|notice board/i;
const CORRECTION = /\bcorrect(?:ion|ed)\b|\bamend(?:ed|ment)?\b|\brevised (?:record|transcript|result|marksheet)\b|\bsupersedes?\b|\breplaces\b|\bre-?issued\b|\bupdated (?:record|transcript|result)\b/i;
const PENDING = /results?\s+(?:is |are )?(?:pending|awaited|withheld)|pending (?:result|verification)|\bawaited\b|not yet (?:declared|published|released|available)|to be (?:declared|announced)|under review|\bwithheld\b/i;
const POLICY_WORD = /\bpolic(?:y|ies)\b|eligibility (?:criteria|rules|norms)|\bguidelines?\b|\bcriteria\b/i;

function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function findMetric(clause) {
  for (const m of METRICS) if (m.re.test(clause)) return m;
  return null;
}

function parseRequirements(text) {
  const out = [];
  for (const clause of text.split(SPLIT)) {
    const m = findMetric(clause);
    if (!m) continue;
    if (m.key === 'backlogs') {
      if (ZERO_BACKLOG.test(clause)) { out.push({ metric: 'backlogs', op: '<=', value: 0 }); continue; }
    }
    for (const p of OP_PATTERNS) {
      const mm = clause.match(p.re);
      if (mm) { out.push({ metric: m.key, op: p.op, value: parseFloat(mm[1]) }); break; }
    }
  }
  return out;
}

function parseFacts(text) {
  const out = [];
  for (const clause of text.split(SPLIT)) {
    const m = findMetric(clause);
    if (!m) continue;
    if (m.key === 'backlogs') {
      if (ZERO_BACKLOG.test(clause)) { out.push({ metric: 'backlogs', value: 0 }); continue; }
      let mm = clause.match(/(\d+)\s+(?:active\s+|current\s+|pending\s+|standing\s+)*(?:backlogs?|arrears?)/i);
      if (!mm) mm = clause.match(/(?:backlogs?|arrears?)[^0-9]{0,15}(\d+)/i);
      if (mm) out.push({ metric: 'backlogs', value: parseFloat(mm[1]) });
      continue;
    }
    const hit = clause.match(m.re);
    const idx = hit.index;
    const after = clause.slice(idx + hit[0].length).match(/^[^0-9]{0,30}?(\d+(?:\.\d+)?)/);
    const before = clause.slice(0, idx).match(/(\d+(?:\.\d+)?)\s*(?:%|\/\s*10)?\s*$/);
    const v = after ? after[1] : before ? before[1] : null;
    if (v !== null) out.push({ metric: m.key, value: parseFloat(v) });
  }
  return out;
}

function cmp(v, op, t) {
  switch (op) {
    case '>=': return v >= t;
    case '<=': return v <= t;
    case '>': return v > t;
    case '<': return v < t;
    default: return false;
  }
}

function studentName(q) {
  const m = q.match(/\b(?:[Dd]oes|[Dd]o|[Ii]s|[Cc]an|[Ww]ill|[Ww]ould|[Hh]as|[Dd]id|[Mm]ay|[Ss]hould)\s+(?:the\s+student\s+)?([A-Z][a-z]+)/);
  if (m) return m[1];
  const words = q.split(/\s+/).slice(1).map(w => w.replace(/[^A-Za-z]/g, ''));
  const i = words.findIndex((w, k) => /^[A-Z][a-z]+$/.test(w) && !/^(drive|campus|placement|recruitment|hiring)$/i.test(words[k + 1] || ''));
  return i >= 0 ? words[i] : null;
}

function companyName(q, student) {
  let m = q.match(/\b([A-Z][A-Za-z0-9&-]{2,})\b(?=\s+(?:drive|campus|placement|recruitment|hiring|process|role|internship))/);
  if (m && m[1] !== student) return m[1];
  m = q.match(/\b(?:for|to|at|with|by)\s+(?:the\s+)?([A-Z][A-Za-z0-9&-]+)/);
  if (m && m[1] !== student) return m[1];
  return null;
}

function mentions(text, word) {
  return word ? new RegExp('\\b' + esc(word) + '\\b', 'i').test(text) : false;
}

function analyze(input) {
  const trace = [];
  const seen = new Set();
  const docs = [];
  for (const d of Array.isArray(input && input.documents) ? input.documents : []) {
    if (!d || typeof d.id !== 'string' || seen.has(d.id)) continue;
    seen.add(d.id);
    docs.push({ id: d.id, text: String(d.text == null ? '' : d.text) });
  }
  const question = String((input && input.question) || '');
  const student = studentName(question);
  const company = companyName(question, student);
  trace.push('Student: ' + (student || 'not found') + '. Company: ' + (company || 'not found') + '.');

  for (const d of docs) {
    const t = d.text;
    const weak = WEAK_SOURCE.test(t) && !(OFFICIAL_SOURCE.test(t) && !STRONG_WEAK.test(t));
    d.official = !weak;
    d.draft = DRAFT.test(t);
    d.correction = d.official && CORRECTION.test(t);
    d.mentionsStudent = mentions(t, student);
    d.mentionsCompany = mentions(t, company);
    d.pending = PENDING.test(t);
    d.policyish = d.official && (POLICY_WORD.test(t) || (/\brequires?\b/i.test(t) && !d.mentionsStudent)) && !(d.mentionsStudent && /transcript|record|result/i.test(t));
    d.refs = docs.filter(o => o.id !== d.id && new RegExp('(?<![A-Za-z0-9])' + esc(o.id) + '(?![A-Za-z0-9])').test(t)).map(o => o.id);
  }
  const byId = Object.fromEntries(docs.map(d => [d.id, d]));

  const replaced = new Set();
  for (const c of docs.filter(d => d.correction)) {
    if (c.refs.length) {
      c.refs.forEach(r => replaced.add(r));
      trace.push(c.id + ' is a correction and replaces ' + c.refs.join(', ') + '.');
    } else {
      const cm = parseFacts(c.text).map(f => f.metric);
      for (const o of docs) {
        if (o.id === c.id || !o.mentionsStudent || o.policyish) continue;
        if (parseFacts(o.text).some(f => cm.includes(f.metric))) { replaced.add(o.id); trace.push(c.id + ' is a correction and replaces ' + o.id + ' (same fact).'); }
      }
    }
  }

  for (const d of docs) {
    if (d.official && d.draft) trace.push(d.id + ' is a draft or outdated, ignored.');
    if (!d.official) trace.push(d.id + ' is not an official source, ignored.');
  }

  const isPolicy = d => {
    if (!d.official || replaced.has(d.id)) return false;
    if (d.policyish) return true;
    if (d.correction) return d.refs.some(r => byId[r] && byId[r].policyish) && parseRequirements(d.text).length > 0;
    return false;
  };
  let policies = docs.filter(isPolicy);
  let finals = policies.filter(d => !d.draft);
  if (company && finals.some(d => d.mentionsCompany)) finals = finals.filter(d => d.mentionsCompany);
  const policyDocs = finals;
  trace.push('Final policy records: ' + (policyDocs.map(d => d.id).join(', ') || 'none') + '.');

  const requirements = [];
  for (const p of policyDocs) {
    for (const r of parseRequirements(p.text)) {
      if (!requirements.some(x => x.metric === r.metric && x.op === r.op && x.value === r.value)) requirements.push({ ...r, policy: p.id });
    }
  }

  const facts = {};
  const factDocs = docs.filter(d => d.official && !replaced.has(d.id) && !d.draft && !policyDocs.includes(d) && (student ? d.mentionsStudent : !d.policyish));
  for (const d of factDocs) {
    for (const f of parseFacts(d.text)) {
      (facts[f.metric] = facts[f.metric] || []).push({ id: d.id, value: f.value });
    }
  }

  const finish = (decision, ids, reason) => {
    let evidence = [...new Set(ids)].filter(id => byId[id]);
    if (evidence.length > 5) evidence = evidence.slice(0, 5);
    if (!evidence.length && docs.length) evidence = [docs[0].id];
    trace.push('Decision: ' + decision + '. ' + reason);
    return { case_id: input && input.case_id, decision, evidence, reason, trace };
  };

  if (!requirements.length) {
    const fallback = policyDocs.length ? policyDocs.map(d => d.id) : policies.length ? [policies[0].id] : [];
    return finish('insufficient_info', fallback, policyDocs.length ? 'The final policy has no rule I can read.' : 'No final policy found.');
  }
  const policyIds = [...new Set(requirements.map(r => r.policy))];

  const checks = requirements.map(r => {
    const list = facts[r.metric] || [];
    const pass = list.filter(f => cmp(f.value, r.op, r.value));
    const fail = list.filter(f => !cmp(f.value, r.op, r.value));
    return { r, list, pass, fail };
  });

  for (const c of checks) {
    if (c.fail.length && !c.pass.length) {
      return finish('ineligible', [c.r.policy, c.fail[0].id], 'Record ' + c.fail[0].id + ' shows ' + c.r.metric + ' = ' + c.fail[0].value + ', which breaks the rule in ' + c.r.policy + '.');
    }
  }
  for (const c of checks) {
    if (c.fail.length && c.pass.length) {
      return finish('insufficient_info', [c.r.policy, c.pass[0].id, c.fail[0].id], 'Records ' + c.pass[0].id + ' and ' + c.fail[0].id + ' disagree about ' + c.r.metric + '.');
    }
  }
  for (const c of checks) {
    if (!c.list.length) {
      const pend = docs.filter(d => d.official && !replaced.has(d.id) && d.pending && (student ? d.mentionsStudent : true));
      const gap = pend.find(d => { const m = findMetric(d.text); return m && m.key === c.r.metric; }) || pend[0];
      return finish('insufficient_info', [c.r.policy].concat(gap ? [gap.id] : []), 'No record shows ' + c.r.metric + (gap ? ' (' + gap.id + ' says it is pending).' : '.'));
    }
  }
  const proof = checks.map(c => c.pass[0].id);
  return finish('eligible', policyIds.concat(proof), 'Every rule in the final policy is met by an official record.');
}

module.exports = { analyze, parseRequirements, parseFacts };
