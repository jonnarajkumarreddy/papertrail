# AI usage log

Tools: Claude (chat, with file and shell tools) for planning, code and tests. Entrant: Raj Kumar Reddy. Nothing was pre-built before kickoff.

## 1. Choosing the problem (Sat 19 Dec)

- Prompt (summarised): which of the three problems suits me, and what does the jury look for?
- AI compared the three. Context War has a fully specified API and an automatic score, Deception Challenge is rubric based, Crisis Manager needs a constraint solver.
- Decision (mine): Problem 1, Context War. Reasons: 70 of 100 points come from hidden test cases, so correctness matters most; the rules are written out in full.

## 2. Reading the spec closely

- Pulled the exact request shape (`documents` is a list of `{id, text}`), the evidence rules per decision, and the score formula from the contest page.
- Key steering decision: cite the minimum. Evidence points are 120 × matches ÷ (submitted + expected), so every extra ID costs points.
- Key design decision: no AI call at request time. The test run is unattended for days, so a model outage, rate limit or slow reply could zero a case. Rules are deterministic and answer in about 1 ms.

## 3. Build and tests

- Wrote the engine in `lib/engine.js`: classify records (official, draft, correction, pending), apply precedence, read rules and facts, decide, pick minimal evidence.
- Wrote 15 practice cases first-class in `test/cases.js` and a scorer in `test/run.js` that uses the contest formula.

### Bugs found by testing, and fixes

| What went wrong | How it showed up | Fix |
|---|---|---|
| Student name not detected when the question starts with a capital "Does" | Another student's CGPA was treated as Asha's, giving `insufficient_info` instead of `eligible` | Made the verb match case-insensitive, added a fallback name finder |
| "minimum CGPA 7.5" not read as a rule (word between "minimum" and the number) | Policy rule missed, so the CGPA proof record was not cited | Allowed a few words between the rule word and the number |
| Gap finder used an always-true condition | Could pick an unrelated pending notice | Prefer a pending notice about the same fact, else any pending notice about the student |

After the fixes all 15 practice cases pass (average 96/100; the one lower case only checks the decision because the packet has no final policy).

## 4. Page

- Small page at `/` to paste a question and records and see the decision, the cited records, and how each record was treated. Built for the "polish and explain itself" judging line.

## 5. Things I did not do

- No login, database or extra services.
- No model call at request time (see section 2).
