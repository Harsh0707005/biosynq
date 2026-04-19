# UVERAA — Startup Context Document
**Use this document to brief Claude in any new conversation about the Uveraa startup.**
*Version 2.0 — Updated March 2026. Reflects unified questionnaire flow (no payment wall), QSM v2.1, BSE v1.1, Clinical Rulebook v1.2, Dietary Rulebook v1.1.*

---

## What Uveraa Is

Uveraa is a **personalized nutrition and supplement company** built on a clinically governed engine. It sells custom 30-day sachet kits — daily supplement packs formulated uniquely for each user — based on a combination of their lifestyle questionnaire responses and blood biomarker data. The core thesis is that most people take generic supplements that don't match their actual biological deficiencies. Uveraa fixes this by treating every user as a unique biological case, not a demographic.

The tone is **premium, slightly motivational, and clinically grounded.** The business objective is conversion, trust, and retention — in that order.

---

## The Product

**A personalized 30-day sachet kit.** Each sachet is a daily dose of 4–8 individually formulated supplements — not a generic multivitamin. The stack is determined by the user's lab results, questionnaire severity scores, dietary preferences, and active health mode. Kits are delivered to the user's door. The subscription model renews in 30-day cycles with a rescore at Day 30 and Day 60.

**Add-ons are never sold separately.** All enrichment nutrients are bundled into the kit.

---

## The User Journey (Unified Flow — No Payment Wall)

The questionnaire flow is a single uninterrupted session. There is no payment wall splitting primary and secondary questions. All questions are collected upfront before the plan is generated.

1. **Complete Biology Assessment** — A single unified questionnaire (Screens 1–17, ~7 minutes). Covers goals, energy, sleep, stress, gut, skin & hair, immunity, hormonal health, diet, activity, daily habits, health background, and supplement preferences. The full assessment is completed before any plan is shown.
2. **Free Body Score & Deficiency Report** — User receives their preliminary body score across all 6 domains, high-level deficiency analysis, and a preview of their nutrient category plan.
3. **Blood Test (Thyrocare)** — User arranges Thyrocare home collection or uploads an existing report. This refines exact dosing and completes the clinical picture.
4. **Finalized Plan + 30-Day Kit Delivered** — Final supplement stack with exact dosing confirmed and kit dispatched.

**Age gate:** Users under 18 are blocked entirely. **Pregnancy/breastfeeding gate:** Supplement plan is blocked; lifestyle report only is allowed.

---

## The Technology Engine

Uveraa is not an AI recommendation system. It is a **deterministic, rule-based clinical engine** — every output is traceable, versioned, and auditable. The system has seven interlocking layers:

### 1. Questionnaire Scoring Map (v2.1)
Raw questionnaire answers are never interpreted directly. They are converted into **seven severity indices** first:
- **ESI** — Energy Severity Index (range 0–18; includes brainFog and water intake inputs added in v2.1)
- **SSI** — Sleep Severity Index → converted to Sleep Severity Band (1–5); includes universal caffeine and screen-before-bed inputs
- **TSI** — Total Stress Index → converted to Stress Severity Band (1–5)
- **GSI** — Gut Severity Index
- **MLI** — Metabolic Lifestyle Index
- **ILI** — Inflammation Lifestyle Index (corrected smoking and alcohol band mapping in v2.1)
- **HRI** — Hormonal Risk Index

These indices feed the Body Score Engine. No other conversion method is permitted.

### 2. Lab Interpretation & Normalization Rulebook (Thyrocare-aligned)
Blood biomarkers are normalized to fixed units before any scoring occurs. Uveraa uses Thyrocare as its primary lab partner. Key markers interpreted: Vitamin D, B12, Ferritin, hs-CRP, HbA1c, Fasting Glucose, Lipid Panel, Liver enzymes (ALT/AST/GGT), Renal markers (Creatinine, eGFR), Iron profile, Uric Acid, Electrolytes, Complete Hemogram. The lab rulebook defines deficiency thresholds, severity triggers, and escalation conditions. **Lab values override lifestyle inputs wherever they conflict.**

### 3. Body Score Engine (v1.1)
A composite **0–100 health score** built from six biological domains:

| Domain | Key Drivers |
|---|---|
| Energy & Vitality | B12, Ferritin, Vitamin D, fatigue symptoms, brain fog, caffeine dependence |
| Sleep & Recovery | SSI band, Magnesium proxy, stress overlap |
| Metabolic Health | HbA1c, Triglycerides, BMI, waist circumference |
| Inflammation Load | hs-CRP, joint pain, BMI, alcohol, smoking, sleep quality |
| Gut & Digestion | GSI, fiber intake, bloating/acidity symptoms, antibiotic history |
| Nutrient Resilience | Full micronutrient panel, sun exposure proxy, fish frequency proxy |

The overall score is a **weighted composite** of all six domain scores. Domain weights are biologically calibrated — metabolic, inflammation, and nutrient domains carry the highest weight because they drive long-term disease risk. Scores are recalculated at Day 30 and Day 60 of each cycle.

**v1.1 changes:** ESI normalization maximum updated to 18 (brainFog and water inputs added). Caffeine dependence in Energy domain sourced from Screen 6 Q5. Fish frequency and sun exposure modifiers added to Nutrient Resilience domain.

### 4. Clinical Rulebook (v1.2)
The governing authority for what supplements are assigned, at what threshold, and for how long. It defines:
- Numeric eligibility thresholds for every biomarker and symptom severity band
- Duration limits (e.g., Sleep Blend max 14 days, Boswellia max 6 weeks)
- Contraindications and chronic disease safeguards (renal protection, pregnancy block)
- Five product categories: Foundation, Deficiency Correction, Metabolic Support, Gut Support, Hormonal/Specialty
- **Escalation Mode:** triggered when a biomarker is dangerously out of range. Supplement plan is adjusted for safety. User is required to seek physician consultation. Kit delivery may be held.
- Active health modes: **Metabolic Mode, PCOS Mode, Liver Support Mode (Level 1 & Level 2), Fertility Mode** (displayed as "Reproductive Wellness Support — Active"), **Escalation Mode** (displayed as "Clinical Review Recommended"), **Anticoagulant Mode** (flags Omega-3, K2, Curcumin, Ginkgo for doctor override), **Renal Gate** (CKD self-report or eGFR < 60 from labs)

**v1.2 changes:** Every input in Section 3 now carries a question source reference [Screen X, Qn]. New safety triggers added: takingAnticoagulants → Anticoagulant Mode; Fatty Liver/NAFLD diagnosis → Liver Support Mode (pre-labs); CKD diagnosis → Escalation Mode + Renal Gate. CLS Factor 4 (Tablet Tolerance) now sourced from Screen 17 Q1. All clinical thresholds unchanged from v1.1.

### 5. Dietary Rulebook (v1.1)
Generates personalized dietary directives — not rigid meal plans. Every user receives protein targets (calculated via Mifflin-St Jeor + TDEE), fiber guidance, carb and fat quality guidance, micronutrient food reinforcement, hydration targets, and behavioral adjustments. Dietary output respects the user's dietary classification: **Vegetarian, Eggetarian, Non-Vegetarian, or Vegan** — no hybrid categories. Dietary logic is always subordinate to Clinical Rulebook in cases of renal or clinical override.

**v1.1 changes:** Thyroid Mode activation reference updated from Screen 25C → Screen 15. Fish frequency directive added (non-veg users who rarely eat fish receive dietary Omega-3 food guidance). Women's MVM soy isoflavone timing advisory added for thyroid patients. Vegan Omega-3 supplement reference corrected from UV-DHA-250MG (rejected) to UV-DHA-EPA-ALGAL.

### 6. Pricing Engine (v11.0)
A **four-tier pricing ladder** (Standard, Premium, Advanced, Clinical). Tier is determined by:
1. **Base Tier** — the lowest tier where contribution margin meets the floor
2. **Clinical Severity Gate** — if a severity trigger is present, tier is elevated by +1 level (once only)
3. **Premium Positioning** — if no severity upgrade was applied, a CBV (Competition Benchmark Value) multiplier can elevate by +1 level

**Maximum total elevation = one tier above the COGS base tier.** No exceptions. **Escalation Mode disables all elevation logic** — only the COGS tier applies, because safety takes absolute priority over margin. All prices are GST-inclusive MRP (18% GST). Ex-GST prices are never shown to users. The only structured discount mechanism is "Reset Advantage" (for returning users). Add-ons are never sold separately.

### 7. IPD — Internal Primary Document
The **single source of truth** for every user. The IPD stores all raw inputs, computed severity indices, mode activations, Body Score breakdown, supplement stack with dosages and durations, interaction and conflict resolution, pricing engine output, and a full audit trail. Every user-facing report (User PDF, Doctor Report) must pull exclusively from the IPD. **No recalculation is permitted inside any report.** Dataset parity is enforced — if IPD lists 8 SKUs, every report lists exactly 8 SKUs.

---

## The SKU Master (Phase 1 — 26 SKUs)

Uveraa's Phase 1 supplement catalogue has 26 SKUs, covering all clinical modes. Key points:
- All Phase 1 Locked SKUs have confirmed suppliers (Walpar or Leo)
- Two SKUs remain Quote Pending: UV-LIVER-MT300_NAC600_Q10100 (Liver Blend L2) and UV-BIOTIN-5000MCG
- Biotin protocol: must be paused 72 hours before any blood draw to avoid immunoassay interference with TSH and Vitamin D results
- MVM nutrient profiles are on file — cumulative overlap engine tracks Iron, Zinc, and Folate contributions from MVMs against standalone SKU assignments
- Vegan Omega-3 is covered by UV-DHA-EPA-ALGAL (algal EPA 150 + DHA 250), Phase 1 Locked, Walpar

---

## Governance Hierarchy

When any two rules conflict, authority flows in this strict order:

1. Clinical Rulebook *(highest authority)*
2. Body Score Engine
3. Dietary Rulebook
4. Pricing Rulebook
5. IPD Format
6. Doctor Report Format
7. User Report Format *(lowest — can override nothing above it)*

Any structural change to any rulebook requires a **version increment and Founder approval.**

---

## Reporting — Three Output Documents

| Document | Audience | Key Rule |
|---|---|---|
| **User PDF Report** | End user | No dosage values. No pricing logic. No internal scores. Tone: premium + motivational. |
| **Doctor Report** | Physician | Clinical language permitted. Full dosage and duration included. |
| **IPD** | Internal/Backend | Complete. Includes everything. Never shown to user. Master audit object. |

**Language rules (User-facing):** Allowed words: support, improve, restore, stabilize. Banned: cure, treat, reverse disease, eliminate condition, guarantee outcome.

---

## Key Safety Rules (Non-Negotiable)

- Users under 18: blocked entirely
- Pregnant or breastfeeding users: supplement plan blocked, lifestyle report only
- Fertility Mode: never reference conception likelihood. Display only as "Reproductive Wellness Support"
- Escalation Mode: triggered by dangerous lab values. Supplement section is restricted. Doctor consultation is mandatory before kit resumes
- Anticoagulant flag: if user reports blood-thinning medication (Screen 16 Q1), Omega-3 >2g, Curcumin, K2, Ginkgo are flagged — no auto-assignment, doctor override mandatory
- CKD/Kidney disease (Screen 15): immediately triggers Escalation Mode + Renal Gate. Blocks Magnesium >200mg, Creatine, high-dose protein
- Dosage values: never shown to users in any format (mg, mcg, IU, CFU)
- Internal scoring logic (weights, indices, thresholds): never exposed to users or client-side code
- Biotin 5000mcg: must be paused 72 hours before blood draws — required advisory in IPD Section 06 and WhatsApp pre-lab reminder

---

## User Dashboard (Built)

A single-page scrollable web dashboard for active plan users (post-lab, full plan state). Key sections:
- **Body Score** — semicircle dial (0–100) with score history list (Baseline → Day 30 pending → Day 60 pending)
- **Six Domain Cards** — score bars, trend indicators
- **Kit Progress** — journey timeline + day progress bar + ETA
- **Daily Sachet Tracker** — 30-day calendar, one-tap "Mark Today as Taken", missed day count with red dot indicators
- **Nutrient Stack** — active SKUs with timing instructions (no dosage values)
- **Biological Observations** — plain-language observations (warn / info / good states)
- **Dietary Guidance** — prioritize / avoid / lifestyle / timing quadrant
- **Improvement Outlook** — 3-phase timeline (Weeks 1–3, 4–6, 7–12)
- **Reports** — Download User PDF, Doctor PDF, View Lab Report
- **Escalation Mode** — when triggered: strong red banner + supplement section greyed out + consult CTA
- **Lab Upload** — CTA for uploading updated labs before Day 30 review
- **Book Consultation** — always visible; mandatory during escalation

**Design system:** DM Serif Display + DM Sans + DM Mono. Deep forest green (`#1a4a3a`) as primary brand color. Warm paper background. Zero external CSS/JS frameworks — pure vanilla.

---

## Admin Dashboard (Designed)

A separate admin-facing interface for the Uveraa operations team covering: user management, order and kit tracking, lab report processing, plan override and escalation management, subscription controls, revenue analytics, compliance logs, and pricing engine outputs. Admin has authority to override clinical flags with logged justification.

---

## What Uveraa Is Not

- Not an AI chatbot that generates supplement recommendations dynamically
- Not a generic supplement brand
- Not a meal plan service
- Not a diagnostic or medical treatment platform
- Not a subscription that auto-renews without clinical review at each cycle

---

## One-Line Thesis

> Uveraa turns your blood work and lifestyle data into a clinically governed, personalized daily supplement sachet — recalibrated every 30 days, delivered to your door.
