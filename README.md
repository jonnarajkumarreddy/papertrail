# Papertrail

Entry for the **Klymb Vibe Code Hackathon**, Problem 1: **Context War**.

Given a question and a packet of short records, Papertrail decides whether a student qualifies for a company drive and cites **the smallest set of records that proves the answer** (at most five).

All data in this repo is fictional.

## Live endpoint

`POST /api/context-war` (no sign-in)

Request:

```json
{
  "case_id": "CW-001",
  "question": "Does Asha qualify for the Nexa drive?",
  "documents": [
    { "id": "D1", "text": "Nexa drive policy (final): CGPA of at least 7.0 and zero active backlogs." },
    { "id": "D2", "text": "Nexa drive policy (draft): CGPA of at least 7.5." },
    { "id": "D3", "text": "Official transcript, Asha: CGPA 7.2." },
    { "id": "D4", "text": "Message from a senior: Nexa now needs a CGPA of 8.0." },
    { "id": "D5", "text": "Exam cell record, Asha: no active backlogs." }
  ]
}
```

Response:

```json
{ "case_id": "CW-001", "decision": "eligible", "evidence": ["D1", "D3", "D5"], "reason": "..." }
```

`decision` is `eligible`, `ineligible` or `insufficient_info`. `evidence` is 1 to 5 distinct IDs taken from the request. Add `"debug": true` to the request to also get a `trace` of how each record was treated.

The home page (`/`) is a small tool: paste a question and records, press Decide, and see which records were cited and why.

## How it decides

No AI model is called at request time. It is plain rules, so it is fast, repeatable and needs no API key.

1. **Read each record.** Is it official or not (a message from a senior is not)? Is it a draft or outdated? Is it a correction? Does it mention the student asked about? Does it say a result is pending?
2. **Apply precedence.** A final policy replaces its draft. An official correction replaces the record it names (or the earlier record about the same fact). Records about other students and unofficial messages are ignored.
3. **Read the rules** in the final policy (for example CGPA of at least 7.0, zero active backlogs, attendance of at least 75%) and **read the facts** in the official records.
4. **Decide.**
   - A proven disqualifier gives `ineligible`, citing the final policy and that one record.
   - Two official records that disagree give `insufficient_info`, citing the policy and both records.
   - A rule with no record gives `insufficient_info`, citing the policy and any "result pending" record.
   - Otherwise `eligible`, citing the final policy plus one proving record per rule.
5. **Never break the contract.** Evidence IDs are always real IDs from the request, never duplicated, never more than five. Any internal error returns a safe `insufficient_info`.

## Run it

Needs Node 18 or newer. No dependencies to install.

```bash
node server.js      # http://localhost:3000
node test/run.js    # runs the practice cases
```

## Tests

`test/cases.js` holds 15 practice cases: the contest demo, one changed fact reversing the answer, corrections in both directions, a pending result, a missing record, conflicting records, other students' records, drafts, unofficial messages, and policies for a different company. `test/run.js` scores each with the contest's own formula (40 points for the decision, evidence points = 120 × matches ÷ (submitted + expected)).

## Deploy

Static page in `public/`, serverless function in `api/context-war.js`. It runs on Vercel as is, with no build step.

## Known limits

- It understands rules and facts written in the common wording (CGPA, backlogs, attendance, 10th and 12th marks, internships, certifications, projects). A rule in a very different style may be missed, in which case it answers `insufficient_info` rather than guessing.
- Pre-built work: none. Everything here was written during the hackathon with AI help; see `PROMPTS.md`.

## Note on the demo case
The demo case (D1 to D5, Asha and the Nexa drive) is the sample from the contest page. The other 14 test cases are my own.
