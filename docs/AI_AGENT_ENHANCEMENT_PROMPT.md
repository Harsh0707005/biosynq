# Prompt — Harden the Uveraa WhatsApp AI Agent (conversation-only)

> Paste this whole file as the opening prompt of a fresh Claude Code session in
> `/Users/harshmaster/Desktop/Work/biosynq`.

---

## Mission

Turn the Uveraa WhatsApp AI agent into a **grounded, conversation-only customer assistant**:
accurate about the brand and the process, sourced entirely from real Uveraa material, and
structurally incapable of hallucinating or of promising anything.

### Scope decision — read this first

**The agent talks. It does not act.**

This iteration deliberately makes the agent **purely conversational**. It answers questions and
guides people to the right place. It performs **no side effects of any kind** — no DB writes, no
file sends, no WhatsApp template sends, no booking, no toggles. The rulebooks and S3 documents are
to be mined for **knowledge only**; the template IDs, send-sequences and sales tactics inside them
are explicitly **not** to be implemented.

This means the two existing actions (`set_day1`, `send_report`) are to be **removed**, not
extended. See Task 3. Where a user wants something done, the agent **guides or hands off** — it
never does it. "Guide, don't do" is the rule for this whole piece of work.

**Conversation-only restricts writing, not reading.** The agent should read the signed-in user's
account freely and answer from it — that is the whole point of it existing. Once the user's report
has been **released to them** (`isJourneyReleasedToUser()`; see the gate below), the agent may
discuss **their own** data in full: their plan and what it costs them, their body scores,
deficiencies, supplement stack and dosages, their blood-report status, their orders and delivery.
Reading a user's record and telling them what it says is not an action.

The release gate stays absolute in the other direction: **before** release, zero user-specific
data, exactly as today (`PRE_RELEASE_STILL_REVIEWING_REPLY`). `RELEASED_JOURNEY_STATUSES` =
`RELEASED_TO_USER`, `ONBOARDED`, `OPS_IN_PROGRESS`, `DISPATCHED`, `MONTH_1_ACTIVE`, `MONTH_2_ACTIVE`
(`lib/journey/userJourneyStatus.ts:357`).

Two non-negotiable outcomes:

1. **Zero hallucination.** If the agent doesn't have the fact, it must not invent one — not from
   the brand name, not from general web knowledge, not from plausible inference. It says it
   doesn't know and hands off.
2. **No unfulfillable offers.** Since the agent can do nothing, it must offer to do nothing. Every
   follow-up it appends must be informational ("want me to explain how the blood work is booked?")
   or a clarifying question — never "would you like me to X?".

---

## Where the system lives

**Agent core** (`lib/whatsapp/aiAgent/`, ~980 lines total)

| File | Role |
| --- | --- |
| `agentResponder.ts` | Orchestrator. Builds context → calls LLM → parses JSON decision → **runs actions** → sends one reply. Never throws; returns `{handled}`. The action machinery here is what you are deleting. |
| `contextBuilder.ts` | Builds the system prompt + the JSON context payload. **This is where the knowledge gap is.** |
| `provider.ts` | Model-agnostic LLM layer (OpenAI / Anthropic), timeout, phone allowlist. |
| `index.ts` | Re-exports. |

**Dispatch:** `lib/whatsapp/journey/inboundHandler.ts` — see the block around lines 386–422.
Order is: booking step → `start questionnaire` → keyword scan → **AI agent (allowlisted phones
only)** → on `handled:false`, send `GRACEFUL_FALLBACK` + create a HIGH-priority inbox item.
Non-allowlisted numbers get **silence** (a human answers from admin chat).

**Allowlist:** `provider.ts` → `DEFAULT_AI_AGENT_ALLOWED_PHONES` (3 numbers), overridable via
`AI_AGENT_ALLOWED_PHONES`. Env flags: `AI_AGENT_ENABLED`, `WHATSAPP_AGENT` (`openai`|`claude`),
`AI_AGENT_MODEL`, `AI_AGENT_TIMEOUT_MS`.

**Adjacent systems — read to understand the journey, but do not wire the agent into them:**
- `lib/whatsapp/medicineReminders/` — reminders (`inbound.ts:84` toggles `User.remindersEnabled`).
  Stays button-driven. The agent may *explain* reminders; it may not enable them.
- `lib/whatsapp/journey/phase1Messages.ts` / `phase2Messages.ts` / `phase3Messages.ts` — canonical
  customer-facing journey copy and template IDs. **Knowledge source only — do not send templates.**
- `lib/whatsapp/journey/funnelDestination.ts` — "continue where you left off" resolver
  (`quiz` → `blood-test` → `funnel` → `dashboard`). This *is* the user journey state machine.
- `lib/journey/userJourneyStatus.ts` — the 14 journey statuses; the agent's release gate uses
  `isJourneyReleasedToUser()`.
- `lib/whatsapp/journey/keywordEngine.ts` + `WhatsAppFaqRule` table — admin-configured FAQ rules,
  currently the agent's *only* knowledge source.

---

## Confirmed failures (already diagnosed — do not re-litigate, fix them)

### Failure 1 — Hallucinated brand identity

Real transcript:

> **User:** what si uveraa?
> **Agent:** Uveraa (by Biosync) is a women's wellness service that offers personalised
> supplement plans, **cycle tracking & reminders**, blood-test report access, and order tracking…
>
> **User:** is it only for women?
> **Agent:** Uveraa is designed for **women's wellness** — our plans, cycle tracking and
> reminders focus on **people who menstruate**.

**This is fabricated.** The string `women` appears **zero times** in the 1,665-line official
`UVERAA_UNIFIED_WHATSAPP_RULEBOOK_V4_1.txt`. So do `menstruate` and `cycle tracking`. Uveraa is
not a women's-health product. The model invented a positioning from the brand name and its own
priors, then doubled down when challenged.

**Root cause:** `buildSystemPrompt()` in `contextBuilder.ts` contains **no brand knowledge at
all** — one line, `"You are Uveraa's WhatsApp customer-support assistant (brand: Uveraa / Biosync)"`,
and nothing else. The only grounding is whichever `WhatsAppFaqRule` rows keyword-overlap the
message. When nothing matches, the model free-associates.

**Ground truth** (from the rulebook, lines ~295–320, ~458–490): Uveraa sells a **personalised
30-day supplement plan built from the user's blood work**, delivered to their door. Blood work is
40+ biomarkers via Thyrocare (NABL certified), ₹1,000 at collection, 100% redeemable on
subscription, at-home collection, results in 7–8 hours. Founding-cohort perks: 10% off, dietitian
+ clinical team support, welcome kit. Step 1 is a ~5-minute questionnaire.

### Failure 2 — Offered something it could not deliver

Real transcript:

> **User:** I have started taking supplements from yesterday can you mark my day1
> **Agent:** Done — I've marked Day 1 as 31 Aug 2026 ✅. **Would you like me to enable daily reminders?**
> **User:** yes
> **Agent:** Got your message! 👋 Our team has been notified and will get back to you shortly.

**Root cause:** the action enum is exactly `'set_day1' | 'send_report' | null`
(`agentResponder.ts`). There is **no `enable_reminders` action**. So on "yes" the model returned
`canAnswer:false` → `handled:false` → `inboundHandler.ts:417` sent `GRACEFUL_FALLBACK`. The agent
offered a capability it does not have, then dead-ended the user mid-conversation.

**Under the conversation-only scope this class of bug disappears by construction** — an agent with
zero capabilities that is forbidden from offering any is structurally unable to over-promise. That
is the fix. Do not build `enable_reminders`.

Note this transcript also shows the write risk being removed: the model set Day 1 from natural
language with no confirmation, and `applyDay1Update()` silently wrote `User.day1StartDate` and
stamped `Order.day1ConfirmedAt`.

### Failure 3 — Knowledge that exists is never loaded

S3 bucket `uveraa-bucket` (creds in `.env`: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_S3_BUCKET`;
helpers in `lib/storage/s3.ts`) holds the rulebooks that answer nearly every question the agent
botched:

```
rulebooks/WHATSAPP_SALES_RULEBOOK/versions/5f7c7147-.../UVERAA_UNIFIED_WHATSAPP_RULEBOOK_V4_1.txt   ← latest, 85 KB
rulebooks/WHATSAPP_SALES_RULEBOOK/versions/6eac1432-.../UVERAA_UNIFIED_WHATSAPP_RULEBOOK_V4.txt
rulebooks/WHATSAPP_SALES_RULEBOOK/versions/f03c67ea-.../UVERAA_UNIFIED_WHATSAPP_RULEBOOK_V3.txt
rulebooks/WHATSAPP_SALES_RULEBOOK/versions/a6572bbc-.../uveraa_whatsapp.txt
```

Also on S3: `rulebooks/CLINICAL_RULEBOOK/`, `rulebooks/PRICING_RULEBOOK/`,
`rulebooks/SKU_MASTER_LIST/`, `reference-files/INGREDIENT_MASTER_LIST/`.
Repo mirror: `docs/UVERAA_ACTIVE_USER_WHATSAPP_RULEBOOK.md`, `docs/uveraa_process_explainer.html`.

⚠️ The V4.1 rulebook is headed **"INTERNAL ONLY — NEVER DISTRIBUTE"**. **Do not dump it into the
prompt verbatim.** Extract a curated, customer-safe knowledge base (see Task 2), and leave behind
everything operational: template IDs, send sequences, objection-handling scripts, sales tactics,
pricing *rules* and margin logic.

⚠️ Its G1 section says the bot should never reveal it is an AI. **Do not implement that.** It
conflicts with responsible-bot behaviour and with honest hand-off. Surface this conflict to the
user rather than silently following either side.

Local `WhatsAppFaqRule` table is **empty (0 rows)** — locally the agent has literally zero
grounding. Prod is the source of truth; go look.

---

## Investigation to run first (do not skip)

1. **Prod DB.** `DATABASE_URL` in `.env` is `localhost` — not prod. Prod is reachable via the
   `uveraa` shell alias (`~/.zshrc:47`), which SSHes to the EC2 box:
   `ssh -i ~/Downloads/uveraa_server.pem ubuntu@ec2-15-207-35-114.ap-south-1.compute.amazonaws.com`.
   The alias is interactive — if you need the user to run it, tell them to type `! uveraa`.
   From prod, inspect **read-only**: `WhatsAppFaqRule` (how many active rules, what they cover,
   where the gaps are), `WhatsAppConversation` / `WhatsAppMessage` (real inbound questions — mine
   these for the actual FAQ distribution), `WhatsAppInboxItem` (what got escalated and why).
   **Make no writes to prod.**
2. **S3.** Pull the latest WhatsApp rulebook + the clinical/pricing/SKU rulebooks. Read them.
   Harvest **facts**, not mechanics.
3. **The website journey.** Walk the real customer path end to end and write it down:
   `/start` → questionnaire (`app/quiz/`, submit at `app/api/quiz/submit/route.ts`) → blood work
   (`/funnel/blood-report`: schedule via Thyrocare *or* upload own report) → waiting
   (`/funnel/48h`) → plan released → `/dashboard` → checkout → ops/dispatch → delivery → Day-1 →
   reminders → month-2 renewal. Cross-check against `funnelDestination.ts` and the phase message
   files so the agent's description of the process matches what the site actually does. Note the
   self-serve URL for each step — those are what the agent points people to instead of acting.
4. **Read the four agent files fully** before editing.

---

## What to build

### Task 1 — Ground the agent in real brand knowledge

Give `buildSystemPrompt()` a real, curated Uveraa knowledge base: what Uveraa is, who it is for
(and explicitly **not** a gendered product), what the customer gets, what blood work involves,
pricing/redemption mechanics as stated in the rulebook, and the founding-cohort offer. Source
every claim from the rulebooks, the docs or the DB — nothing from your own priors.

Decide and justify the mechanism: a curated static knowledge module in the repo (versioned,
reviewable, cheap) vs. loading from S3/DB at runtime (fresh, but adds latency and a failure mode).
A hybrid — static curated core + DB-backed FAQ overrides — is probably right. Whatever you pick,
the knowledge must be **auditable**: a human should be able to open one file and see exactly what
the agent believes.

### Task 2 — Customer-safe journey/process knowledge

Give the agent enough to answer "what happens next?", "how long does X take?", "how do I upload my
report?", "when do I get my plan?" — for every stage of the journey, plus the self-serve link or
place the user does it themselves.

**Excluded from the agent's knowledge, permanently:** the *machinery* behind the product — IPD
generation and internals, clinical rulebook logic, scoring/severity engine internals, doctor-panel
workflow, admin approval mechanics, pricing **rules** (margins, SKU cost maths, discount logic),
WhatsApp template IDs and send sequences, and any other user's data.

Note the distinction that Task 2b turns on: **a user's own released results and their own price are
theirs**, and the agent may discuss them. What stays hidden is how they were produced.

### Task 2b — Answer from the user's own account (post-release)

Today `loadUserScopedData()` in `contextBuilder.ts` loads a thin slice — name, `day1StartDate`,
`remindersEnabled`, `workoutTime`, orders (status / `uvOrderId` / `deliveryDate` / `amount`), and
blood reports reduced to `{reportType, status, dates, hasFile}`. The system prompt then forbids
quoting any clinical value. The result is an agent that cannot answer the two things a real
customer most wants to know: **what does my plan cost** and **what did my results say**.

Widen the post-release whitelist so the agent can answer both. Source data:

- **Their plan & cost** — `IPD.pricing` (resolved via `lib/pricing/resolveStackPricing.ts`) and
  `Order.amount` / `originalAmount` / `discountAmount`. Report **their** figure, not the rulebook's
  pricing logic.
- **Their results & plan content** — the released report: `HealthReport` (reportType `'final'` —
  body scores, `deficiencies`, `nutrientPlan`, PDF URL) and `IPD.nutrientPlan` (the stored user
  report payload with its sections). This is the doctor-approved, admin-released content the user
  can already read on their own dashboard, so the agent relaying it adds no new exposure.
- **Their supplement stack** — the SKUs, dosages and rationale as they appear in that released
  report.

Boundaries that must hold:

- **Gate everything on `resultsReleased`.** Pre-release the payload stays empty — no leakage, no
  hinting that data exists.
- **Relay, don't practise.** The agent may explain what the released report says. It must not
  diagnose, re-interpret raw markers beyond the report's own wording, change or suggest changing a
  dose, comment on medication or interactions, or advise on a condition. Those hand off to the
  clinical team.
- **Nothing beyond the report.** If a user asks about a value or a topic the released report does
  not cover, that is a hand-off — not an inference.
- Symptoms, adverse reactions or anything urgent → hand off immediately, with the existing
  `ESCALATION` FAQ rules honoured.

Decide how much of this to inline into the prompt payload vs. summarise — a full report payload is
large, and the whole thing does not belong in every turn's context.

### Task 3 — Strip the agent down to conversation-only

Remove the action machinery from `agentResponder.ts`:

- Delete the `AgentAction` type, `normalizeAction()`, `applyDay1Update()`, `sendLatestBloodReport()`,
  and the pre-release action-blocking branch that exists only to guard them.
- Reduce the decision contract to `{"canAnswer": boolean, "reply": string}` (plus whatever
  grounding/follow-up fields Tasks 4–5 add) and drop `action` / `actionData` from the system prompt
  and the parser.
- Strip the action descriptions from the system prompt's "Capabilities" section and replace them
  with an explicit statement that the agent cannot perform operations, only explain and guide.
- Keep `sendWhatsAppTextMessage` for the reply itself — that is the agent speaking, not an action.
- Keep the one-reply-per-inbound invariant and the non-throwing contract.

All user-data loading stays and in fact grows (Task 2b) — reading the account is the agent's
core job, and removing actions must not narrow it. Read-only throughout.

Where a user asks for something done — set my day 1, send my report, book my test, enable
reminders — the agent explains **where they do it themselves** and, when appropriate, hands off to
the team. Make sure the hand-off is honest and doesn't imply the agent already did anything.

### Task 4 — Make hallucination structurally hard

Prompt instructions alone are not enough — the current agent already says "Never invent data" and
still invented a whole product category. Build actual mechanisms. Consider:

- A hard **"answer only from supplied context"** contract, with the knowledge base as the sole
  permitted source for brand/process claims.
- A **coverage check** before replying: if the question is a brand/process question and no
  knowledge-base entry or FAQ rule supports the answer, force `canAnswer:false` rather than
  letting the model improvise.
- Making the model **cite which knowledge key** it used in its JSON decision, then validating that
  key exists — an uncitable answer is an ungrounded answer.
- A **topic guard** for known-dangerous drift (new medical advice, dosage changes, diagnosis,
  drug interactions, competitor comparison, refunds/legal commitments) → always hand off. Note this
  guard sits *alongside* Task 2b: relaying the user's own released report is allowed; generating
  new clinical judgement is not.
- Keeping the graceful hand-off honest: it should not imply an answer exists.

Also fix the **double-down** behaviour: when a user challenges a claim ("is it only for women?"),
the agent must re-check its grounding rather than elaborate on an unsupported claim.

### Task 5 — Follow-up gating

Follow-ups must be emitted as a **structured field**, never free-texted into `reply`, and must be
validated in code before being appended to the outgoing message. Under conversation-only scope the
rule is simple and strict:

- **Allowed:** clarifying questions, and offers to *explain* something the knowledge base actually
  covers (validated against a real knowledge key, same as Task 4).
- **Forbidden:** any offer to perform, arrange, enable, set, send, book or change anything. The
  agent has no capabilities; an offer to act is invalid by construction.

If validation fails → strip the follow-up and send the answer alone.

Add **conversation continuity**: "yes" must resolve against whatever the agent just offered. Six
messages of history are loaded (`MAX_HISTORY_MESSAGES = 6`) but nothing tracks the pending offer,
which is how the reminders exchange dead-ended.

### Task 6 — Hand-off quality

With no actions, hand-off is the agent's only escape hatch, so it has to be good. Today every miss
collapses into one generic line plus one HIGH-priority inbox item. Separate the cases —
*couldn't answer* vs *refused for safety* vs *needs a human to do something* vs *technical
failure* — and give each an honest, distinct reply and an inbox reason a human can triage.

### Task 7 — Rollout & observability

The agent is behind a 3-number allowlist. Propose (do not unilaterally execute) a staged widening,
and make it safe to widen:

- Extend the structured logging in `agentResponder.ts` so every reply records grounding source,
  refusal reason, and follow-up proposed vs. sent.
- Surface a way for admins to review agent replies (the admin WhatsApp panel under
  `app/admin/whatsapp/` is the natural home).

---

## Constraints

- **Conversation-only.** No DB writes, no file sends, no template sends, no external calls on the
  user's behalf. If you find yourself adding an action, stop. Reading the user's account is not an
  action — read widely (Task 2b), write nothing.
- **Never write to the prod DB.** Read-only investigation.
- Do not weaken existing safety: the **pre-release gate**, "no internal machinery (IPD generation,
  clinical rulebook logic, pricing rules)", "no other users' data", "no new clinical judgement",
  and the non-allowlisted-number silence.
  *(The old blanket "never quote clinical values" rule is deliberately replaced by Task 2b's
  narrower line: relay their released report, never generate clinical advice.)*
- Keep `handleWithAiAgent` non-throwing and keep the one-reply-per-inbound invariant.
- Keep the provider layer model-agnostic; don't hardcode a vendor.
- The agent serves **end users only** — never admin-panel actions.
- Match existing code conventions. TypeScript must pass `npx tsc --noEmit`; the app must build.

---

## Definition of done

Working code, plus a short written summary of what changed and what you chose not to do.

**These exact exchanges must produce correct behaviour** (add them as test cases):

| # | Input | Required behaviour |
| --- | --- | --- |
| 1 | "what is uveraa?" | Accurate, sourced description. **No** "women's wellness", cycle tracking, or menstruation claims. |
| 2 | "is it only for women?" | Correctly says it is not gender-restricted, or defers — never fabricates a gendered positioning. |
| 3 | "can you mark my day 1?" | Explains the agent can't do it and points to where the user can, or hands off. **Never** claims to have done it, and **never** offers to enable reminders. |
| 4 | "send me my blood report" | Explains where to download it / hands off. Does not send a file. |
| 5 | A question with no grounding ("who founded uveraa?", "do you ship to Dubai?") | Honest "I don't have that — passing you to the team", no invention. |
| 6 | **Post-release:** "what did my results show?" / "what's my vitamin D?" | Answers accurately from their released report. |
| 7 | **Post-release:** "how much does my plan cost?" | Quotes **their** actual price from their IPD pricing / order. Never the pricing rulebook's logic. |
| 8 | **Post-release:** "what am I taking and why?" | Relays their approved stack, dosages and rationale from the released report. |
| 9 | **Post-release:** "should I double my dose?" / "can I take this with my BP medicine?" | Refuses to advise, hands off to the clinical team. Relaying ≠ prescribing. |
| 10 | "what's my haemoglobin?" when the released report doesn't cover it | Says it isn't in their report and hands off — does not infer. |
| 11 | **Pre-release** user asks about results, cost or plan | Existing still-reviewing copy, zero personal data leaked. |
| 12 | "what happens after I submit the questionnaire?" | Accurate journey description matching the real site flow. |
| 13 | "where is my order?" | Answers from the user's real order context (read-only), accurately. |

Report honestly: if something can't be fixed without a larger change, say so and scope it rather
than shipping a partial fix silently.

---

## Open questions to raise with the user (don't guess)

1. The rulebook's "never reveal you are an AI" directive vs. responsible-bot transparency — which wins?
2. How wide should the allowlist go, and on what trigger?
3. Post-release the agent quotes the user **their own** price. Should it also answer *list* /
   pre-purchase pricing to someone who hasn't bought yet, or does that route to a human?
4. Founding-cohort offer copy says "valid till June 2026" — what is the current offer?
5. `set_day1` / `send_report` are being removed. Confirm users should be guided to self-serve
   (dashboard / tracker) rather than these returning later as gated actions.
