# UVERAA — FULL PIPELINE DUMMY TEST SKILL
## Status: PRODUCTION · Version 2.0 · March 2026
## Supersedes: v1.0
## Trigger: When user types "Run dummy pipeline" or "Run pipeline test"

---

## What Changed in v2.0

Steps 4, 5, and 6 updated to reflect new locked document formats:
- IPD: Patient-hybrid format (Nupur's structure, v2.0)
- Doctor Report: Nupur's narrative format with DOCTOR_APPROVAL block (v4.0)
- User Report: Nupur's format with 5 amendments (v3.0)

Steps 1, 2, 3 unchanged.

---

## When This Skill Activates

This skill activates when the user writes any of the following:
- "Run dummy pipeline"
- "Run pipeline test"
- "Run full pipeline"
- "Generate dummy user"
- Or any variation asking for a full end-to-end pipeline test

The user will either provide a PROFILE BRIEF or write "assume profile as per you."

---

## If User Writes "Assume Profile As Per You"

Claude selects a clinically realistic archetype that:
- Has at least 2–3 active modes
- Has Band 3–4 on at least 3 severity indices
- Has at least one severe lab deficiency
- Represents a typical Uveraa customer (urban Indian adult, 28–48)
- Is different from Rahul Mehta (UV-2026-0001), Nupur Siyal (UV-2026-0002), and Priya Kapoor (UV-2026-0004)

Claude announces the chosen archetype before starting Step 1:
"Chosen archetype: [brief description]. Proceeding with pipeline."

Assign the next available User ID in sequence from existing files.

---

## PROFILE BRIEF FORMAT (when user provides one)

User types some or all of the following. Any field not provided — Claude infers
a realistic value consistent with the archetype:

```
Name         : [Full name]
User ID      : [e.g. UV-2026-0005]
Age          : [number]
Gender       : [Male / Female]
City         : [Indian city]
Diet         : [Vegetarian / Eggetarian / Non-Vegetarian / Vegan]
Occupation   : [e.g. office worker, sedentary]
Primary Goal : [Energy & Focus / Hormonal Balance / Weight Management /
                Better Sleep / Gut Health / Skin & Hair / Stress Relief /
                Muscle & Fitness / Immunity / General Wellbeing]
Archetype    : [Free text]
```

Any field left blank → Claude fills it in realistically and notes what was assumed.

---

## EXECUTION — 6 STEPS IN STRICT SEQUENCE

Do not skip any step. Do not proceed to the next step until the current step
is confirmed complete. Read all referenced skill and rulebook files from
project knowledge before beginning — never rely on cached values.

---

### STEP 1 — GENERATE DUMMY RAW INPUT PROFILE

Read: UVERAA_RAW_INPUT_PROFILE_SKILL.md (schema v3.0)
Reference schema: patient_UV-2026-0001_RahulMehta.json

Generate: `raw_[UserID]_[Name].json`

Rules:
- Follow UVERAA_RAW_INPUT_PROFILE_SKILL.md exactly for all field names,
  valid options, and unified screen structure (Screens 3–17)
- All 17 questionnaire screens must be populated
- All v2.1 fields required (brainFog, caffeinePerDay, screenBeforeBed,
  waterLitresPerDay, alcoholFrequency, fishFrequency, smokingStatus,
  sunExposure, takingAnticoagulants, diagnosedConditions, tabletTolerance,
  preferredTiming, swallowingDifficulty)
- Gender-specific Screen 11 fields match declared gender

Part B blood markers — COMPLETE Thyrocare panel.

Internal consistency rules apply (Low B12 → MCV elevated etc.)

Step 1 confirm: "Step 1 complete — [X] questionnaire fields, [Y] blood
markers. Internally consistent: Yes."

---

### STEP 2 — GENERATE RAW INPUT DOCUMENTATION FILE

Read: UVERAA_RAW_INPUT_PROFILE_SKILL.md (PDF layout section — locked v4.0)

Generate: `RAW_[UserID]_[Name].html`

Layout (locked):
- Topbar: UVERAA · RAW INPUT PROFILE · INTERNAL · NEVER DISTRIBUTE
- Patient strip: 7 cells
- Part A sections A1–A13
- Part B sections B1–B8
- Footer: UID · Patient Name · Schema v3.0 · CONFIDENTIAL

Step 2 confirm: "Step 2 complete — raw documentation file generated.
[X] Part A sections, [Y] Part B sections."

---

### STEP 3 — CONVERT RAW INPUT → PATIENT JSON (FULL SCORING)

Read all of these from project knowledge:
- UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.docx
- UVERAA_LAB_INTERPRETATION___NORMALIZATION_RULEBOOK.docx
- UVERAA_-_BODY_SCORE_ENGINE_V1_1.docx
- UVERAA_CLINICAL_RULEBOOK_V1_2.docx
- UVERAA_-_DIETARY_RULEBOOK_V1_1.docx
- Uveraa_SKU_Master_List.xlsx (validate every skuCode here)

Generate: `patient_[UserID]_[Name].json`

**3a — QSM v2.1 scoring (all 7 indices)**
**3b — Lab interpretation (per Lab Rulebook)**
**3c — BSE v1.1 domain scoring (all 6 domains)**
**3d — Mode activation (Clinical RB v1.2) — all 8 modes including Anticoagulant + Renal Gate**
**3e — Supplement stack** — validate every skuCode against SKU Master
**3f — Boosters**
**3g — Risk flags** including MVM cumulative overlap log
**3h — ESI scan (UVERAA_ESI_SECTION17_SKILL.md)** — min 3, max 12 signals
**3i — Dietary guidance** per Dietary RB v1.1
**3j — Patient JSON construction** — no pricing fields

Step 3 confirm:
"Step 3 complete — patient JSON generated.
 Body Score: [X]/100
 ESI [x] B[n] · SSI [x] B[n] · TSI [x] B[n] · GSI [x] B[n]
 MLI [x] B[n] · ILI [x] B[n] · HRI [x]
 Active modes: [list or None]
 Primary stack: [X] SKUs · Boosters: [X] eligible
 ESI: [X] signals ([A] Layer A + [B] Layer B)
 SKU validation: all passed ✓"

---

### STEP 4 — GENERATE IPD

**Read: UVERAA_IPD_REPORT_SKILL.md v2.0 (patient-hybrid format)**
Format reference: `IPD_UV-2026-0002_NupurSiyal.json`

Pre-flight:
1. Parse all 8 pricing variables live from UVERAA_PRICING_RULEBOOK_V11.docx §3. Never hardcode.
2. Read COGS + Competition MRP for each skuCode live from Uveraa_SKU_Master_List.xlsx. Never hardcode.
3. Run 8-step pricing engine (Pricing RB v11 §4)
4. Parity: Section 05 SKU count = supplements array count. STOP if mismatch.
5. guardrailPass = true. STOP if false. manualMRP absent. STOP if found.

Generate: `IPD_[UserID]_[Name].html`

**All 17 sections mandatory:**

01 Your Health Snapshot (Body Score + internal scoring sealed block)
02 Your Blood Work Analysis (all biomarkers with plain-language interpretation)
03 Your Priority Deficiencies (ranked · values · targets — NO dosages)
04 Your Lifestyle Profile (sleep · exercise · diet · stress · hydration)
05 Your Personalized Supplement Stack
   - Patient-visible: User Display Name + Sub Text from SKU Master · what it does · timing · why · expected improvement (NO dosages)
   - Sealed internal block: skuCode · exact dosage · triggerFlag · clinical rationale
06 Your Daily Protocol (morning + evening sachets · meal pairings · timing)
07 Your 90-Day Journey (week-by-week · Day 30/60/90 milestones)
08 Your Nutrition & Lifestyle Guide (protein target · prioritise · avoid · lifestyle shifts · supplement timing — per UVERAA_REPORT_GENERATION_SKILL.md v3.0 Amendment 4 structure)
09 Drug & Supplement Interaction Check (current meds · per-supplement matrix)
10 Tracking Your Results (feeling · visual · biomarker · Body Score evolution)
11 Your Support System (daily WhatsApp · monthly check-in · escalation)
12 Guarantee & Refund Policy
13 Your Plan Investment (finalMRP · Reset Advantage · pricing engine log in sealed internal block)
14 Month 2 & 3 Adaptation Preview
15 Frequently Asked Questions
16 Your Personalization Model (patient-facing Uveraa description + sealed internal block: algorithm version, confidence scores, engine logic)
17 ESI — hard partition · FOUNDER + PRODUCT ONLY badge · Layer A + Layer B signals per UVERAA_ESI_SECTION17_SKILL.md

Design: Playfair Display + Syne + Lora · Forest green + Terracotta + Gold + Cream
Internal sealed blocks: JetBrains Mono · display:none from patient view

Step 4 confirm:
"Step 4 complete — IPD generated.
 Final MRP: ₹[X] (engine-computed ✓)
 Gross Margin: [X]% (floor [X]% ✓)
 All 17 sections: ✓
 Pricing parity: [X] SKUs matched ✓
 Sealed internal blocks: Sections 01, 05, 13, 16 ✓
 Section 17 ESI: [X] signals ([A]A + [B]B) ✓
 Escalation: [Active / Clear]"

---

### STEP 5 — GENERATE DOCTOR REPORT

**Read: UVERAA_DOCTOR_REPORT_SKILL.md v4.0 (Nupur's narrative format)**
Format reference: `DOCTOR_REPORT_UV-2026-0002_NupurSiyal.json`

Pre-flight:
1. _pricing._computedAt present
2. Section 05 supplement count = _pricing.skuBreakdown count
3. guardrailPass = true
4. modes.escalation.active checked — render escalation banner if true
5. indexTriggers has exactly 7 entries

Governance:
- Full dosages (mg/IU/mcg/CFU) VISIBLE in Section 05 — mandatory
- No COGS, grossMargin, pricing math (exception: finalMRP for plan tier reference in Section 08)
- Body Score in patient banner only
- Section 17 ESI NEVER included
- Uveraa Engine Logic NOT included (IPD Section 16 sealed block only)
- All 9 sections present
- DOCTOR_APPROVAL block in Section 09 — blank approval_status at generation
- user_report_released: false at generation

Generate: `DR_[UserID]_[Name].html`

Step 5 confirm:
"Step 5 complete — Doctor Report generated.
 Sections: 9/9 ✓ · Dosages: visible ✓
 Pricing: hidden ✓ · ESI: not included ✓
 Uveraa Engine Logic: not included ✓
 DOCTOR_APPROVAL block: present, blank ✓
 user_report_released: false ✓"

---

### STEP 6 — GENERATE USER REPORT

**Read: UVERAA_REPORT_GENERATION_SKILL.md v3.0 (Nupur's format + 5 amendments)**
Format reference: `USER_REPORT_UV-2026-0002_NupurSiyal.json`

Pre-flight:
- Dummy test: proceed without sign-off, mark clearly as TEST
- guardrailPass = true confirmed

Governance — strict:
- **Amendment 1**: Supplement names = `User Display Name` from SKU Master. Sub Text = card subtitle. No internal names.
- **Amendment 2**: "What Your Blood Work Revealed" (not "Core Biological Observations" or "Your Three Priorities")
- **Amendment 3**: "What Your Blood Work Revealed" (findings) precedes "Your Clinical Focus Areas" (interventions). Separate sections. Never merged.
- **Amendment 4**: "Your Nutrition & Lifestyle Guide" — protein target + Prioritise Daily + Reduce or Avoid + Daily Lifestyle Shifts + Supplement Timing Notes. Replaces old Sections 08+10.
- **Amendment 5**: NO dosages (mg, mcg, IU, CFU, g) anywhere. Zero exceptions.
- Mode names reworded: PCOS Mode → "Hormonal Balance Support" · Metabolic Mode → "Metabolic Optimisation" · Liver Support → "Liver Wellness Support" · Escalation Mode → "Clinical Review Recommended"
- Price: finalMRP shown · no COGS or margin
- Language: support / improve / restore / stabilise. NEVER: cure / treat / reverse / eliminate / guarantee

Design: Playfair Display + Syne + Lora · Forest green + Terracotta + Gold + Cream

Generate: `UV_[UserID]_[Name].html`

Step 6 confirm:
"Step 6 complete — User Report generated.
 Dosages: hidden ✓ · Pricing: ₹[X] shown ✓
 Supplement names: User Display Names ✓
 Section order: Blood Work → Focus Areas ✓
 Nutrition section: unified ✓
 Condition names: reworded ✓ · Language: compliant ✓"

---

### FINAL SUMMARY (after all 6 steps)

Output exactly this block:

```
PIPELINE COMPLETE — [Name] ([UserID])
──────────────────────────────────────
Profile      : [archetype one-liner]
Body Score   : [X] / 100
Active modes : [list or "None"]
Stack        : [X] primary SKUs · [X] boosters eligible
Final MRP    : ₹[X] (engine-computed)
Gross Margin : [X]% ✓
ESI signals  : [X] ([A] Layer A + [B] Layer B)
──────────────────────────────────────
Files:
  1. raw_[UserID]_[Name].json       ← Raw questionnaire + Thyrocare panel
  2. RAW_[UserID]_[Name].html       ← Internal documentation
  3. patient_[UserID]_[Name].json   ← Scored clinical input
  4. IPD_[UserID]_[Name].html       ← IPD (17 sections, patient-hybrid, engine-priced)
  5. DR_[UserID]_[Name].html        ← Doctor Report (narrative format, v4.0)
  6. UV_[UserID]_[Name].html        ← User Report (Nupur's format + 5 amendments)
──────────────────────────────────────
QSM v2.1 · BSE v1.1 · Clinical RB v1.2
Dietary RB v1.1 · Governance v1.1 · Pricing RB v11
IPD Skill v2.0 · Doctor Report Skill v4.0 · User Report Skill v3.0
```

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial full pipeline test skill |
| v2.0 | March 2026 | Steps 4, 5, 6 updated for new locked formats: IPD v2.0 (patient-hybrid), Doctor Report v4.0 (narrative + DOCTOR_APPROVAL), User Report v3.0 (Nupur's format + 5 amendments). Final summary block updated. |
