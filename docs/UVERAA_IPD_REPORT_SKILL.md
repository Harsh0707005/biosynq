# UVERAA — IPD REPORT GENERATION SKILL
## Status: PRODUCTION LOCKED · Version 2.0 · March 2026
## Format: Patient-Hybrid (Clinical + Patient-Friendly · Single Document)
## Supersedes: v1.1 (Internal-Only Format)

---

## What Changed in v2.0

The IPD is now a **patient-hybrid document**. It serves simultaneously as:
1. The internal clinical record (scoring, pricing engine, clinical flags, ESI)
2. The patient-deliverable plan document (readable sections, transformation journey, FAQ)

Nupur Siyal (UV-2026-0002) is the locked format reference. All future IPDs follow this structure.

The critical architectural rule: **patient-friendly content lives in Sections 01–16. All internal-only content is sealed in designated internal blocks within relevant sections and in Section 17 (ESI appendix).** A patient reading Sections 01–16 sees no clinical math, no COGS, no scoring weights, no internal flags.

---

## Section Structure — All 17 Sections Mandatory

| # | Section Title | Type | Contents |
|---|---|---|---|
| 01 | Your Health Snapshot | Patient | Body Score · interpretation · assessment date · internal: BSE domain breakdown, suppressor logic (sealed block) |
| 02 | Your Blood Work Analysis | Patient | All biomarkers · values · Uveraa thresholds · status flags · plain-language interpretation |
| 03 | Your Priority Deficiencies | Patient | Top 3 priority areas · current values · targets · plain-language impact |
| 04 | Your Lifestyle Profile | Patient | Sleep · exercise · diet · stress · water · digestive health |
| 05 | Your Personalized Supplement Stack | Patient | Supplement cards · User Display Name (from SKU Master) · what it does · timing · why · expected improvement · internal: skuCode, dosage, triggerFlag, rationale (sealed block) |
| 06 | Your Daily Protocol | Patient | Morning + evening sachet contents · meal pairings · timing instructions |
| 07 | Your 90-Day Journey | Patient | Week-by-week expectations · Day 30/60/90 milestones · transformation narrative |
| 08 | Your Nutrition & Lifestyle Guide | Patient | Protein target · Prioritise Daily · Reduce or Avoid · Daily Lifestyle Shifts · Supplement Timing Notes |
| 09 | Drug & Supplement Interaction Check | Patient | Current medications · interaction matrix · safety status per supplement |
| 10 | Tracking Your Results | Patient | Feeling-based · visual · biomarker · Body Score evolution timeline |
| 11 | Your Support System | Patient | Daily WhatsApp schedule · monthly check-in · escalation contact |
| 12 | Guarantee & Refund Policy | Patient | 30-day guarantee · refund conditions · biomarker improvement commitment |
| 13 | Your Plan Investment | Patient | Final MRP · what's included · per-day cost · subscription (Reset Advantage) · internal: pricing engine log (sealed block) |
| 14 | Month 2 & 3 Adaptation Preview | Patient | Rationale for stack evolution · potential dosage changes · note on personalization |
| 15 | Frequently Asked Questions | Patient | Standard FAQ set (6–8 Q&A pairs) |
| 16 | Your Personalization Model | Patient + Internal | Patient-facing: Uveraa engine explained in plain language · internal sealed block: full Uveraa engine logic, algorithm version, confidence scores |
| 17 | ESI — External Supplement Intelligence | INTERNAL ONLY | SKU gap analysis. Sealed appendix. FOUNDER + PRODUCT TEAM ONLY. Never downstream. Full spec: UVERAA_ESI_SECTION17_SKILL.md |

---

## Sealed Internal Blocks — Architecture

Within patient-facing sections, internal clinical data is stored in sealed `<!-- INTERNAL -->` blocks that render only in the raw HTML source, never in the visible patient view. These blocks are flagged with `display:none` or a collapsible internal panel (founder/ops access only).

Sealed blocks exist in:
- **Section 01**: BSE domain scores (raw + weighted), suppressor identification, severity index summary (all 7 indices with raw scores + bands)
- **Section 05**: Full SKU clinical detail — skuCode, exact dosage (mg/IU/mcg/CFU), triggerFlag, triggerClass, durationAlert, clinical rationale
- **Section 13**: Full 8-step pricing engine log — COGS per SKU, OC, CBV, Min/Max/Int/Mkt/Candidate/Final prices, GM%, guardrail pass/fail
- **Section 16**: Uveraa algorithm version, input parameters, confidence scores, stack generation logic

---

## Section 05 — Supplement Display Rules

**Patient-visible fields:**
- `User Display Name` (from `Uveraa_SKU_Master_List.xlsx` · User Display Name column) — mandatory
- `Sub Text` (from SKU Master · Sub Text column) — maps to supplement card subtitle
- `what_it_does` — plain language. No dosage values.
- `timing` — when to take
- `food_requirement` — what to eat with it
- `why` — patient-facing rationale. No mg/IU/mcg/CFU values.
- `expected_improvement` — timeline language. No numeric dosage targets.
- `how_long` — duration

**Sealed internal fields (never patient-visible):**
- `skuCode`
- `dosage` (exact mg/IU/mcg/CFU)
- `qtyPerMonth`
- `triggerFlag`
- `triggerClass`
- `durationAlert`
- `clinical_rationale`

---

## Section 08 — Nutrition & Lifestyle Guide (Mandatory Structure)

This section replaces Nupur's old Sections 08 (Meal Integration Guide) and 10 (Lifestyle Optimization). Those two sections no longer exist as standalone sections.

Required subsections in order:
1. **Protein Target** — calculated value in g/day (Mifflin-St Jeor + TDEE + Clinical RB multiplier). Show as: "Your protein target: XX grams per day." Brief 1-sentence why. No formula shown.
2. **Prioritise Daily** — 5–6 food/habit directives. Patient-specific to diet type + deficiency profile + active modes.
3. **Reduce or Avoid** — 4–5 items. Patient-specific.
4. **Daily Lifestyle Shifts** — 4–6 behavioural directives (timing, movement, hydration, screen, sleep consistency). Driven by active severity indices (SSI, TSI, ESI).
5. **Supplement Timing Notes** — 2–3 key food-supplement pairing notes (e.g., iron + Vitamin C, D3 + fat, probiotic timing).

All content must be patient-specific. No generic filler. Every directive must trace to a clinical signal (lab value, mode, index band, diet type).

---

## Section 13 — Plan Investment (Pricing)

**Patient-visible:**
- `finalMRP` — displayed as monthly kit price
- What's included (number of supplements, sachets, delivery, doctor review, WhatsApp support)
- Per-day cost (`finalMRP / 30`)
- Reset Advantage block (RESET_DEPOSIT + RESET_DISCOUNT per Pricing RB v11 §11)

**Sealed internal block:**
- Full 8-step pricing engine log (per Pricing RB v11 §4)
- COGS per SKU + monthly COGS total
- OC, CBV, Min, Max, Int, Mkt, Candidate, Final prices
- GM%, guardrail pass/fail
- Pricing variables used (all 8)

---

## Section 17 — ESI (Internal Appendix)

Hard visual partition before Section 17. Black barrier with:
```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION 17 — INTERNAL APPENDIX · NEVER DISTRIBUTE
FOUNDER + PRODUCT TEAM ONLY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

Full ESI spec: `UVERAA_ESI_SECTION17_SKILL.md`
- Layer A: Framework-sourced supplement gaps
- Layer B: Evidence-based external signals
- Minimum 3 signals, maximum 12
- All Layer B signals require safetyNote
- Summary bar: Total gaps · Layer A · Layer B · High priority · New SKU required

---

## Pricing Engine — Pre-Flight (Mandatory Before Generation)

1. Parse all 8 pricing variables live from `UVERAA_PRICING_RULEBOOK_V11.docx` §3. Never hardcode.
2. Read COGS + Competition MRP per skuCode live from `Uveraa_SKU_Master_List.xlsx`. Never hardcode.
3. For PER_KG SKUs: `monthly_COGS = (grams_per_day × 30 / 1000) × cost_per_kg`
4. Run 8-step engine (Pricing RB v11 §4). Log all intermediate values in Section 13 sealed block.
5. `guardrailPass` must be `true`. Block generation if false.
6. Parity: SKU count in Section 05 must equal `_pricing.skuBreakdown` count. Block if mismatch.
7. `manualMRP` must be absent. Block if found.

---

## Hard Governance Rules

| Rule | Detail |
|---|---|
| **No dosages in patient-visible content** | mg / IU / mcg / CFU / g never appear in any patient-readable field. Zero exceptions including Section 08 food pairing notes. |
| **User Display Name mandatory** | Section 05 supplement cards always use SKU Master `User Display Name`. Never internal name, never ingredient list. |
| **Sub Text as card subtitle** | SKU Master `Sub Text` column is the supplement card subtitle. Not a custom string. |
| **Pricing never manual** | `_pricing` injected by pipeline only. `manualMRP` triggers hard block. |
| **Section 17 never downstream** | ESI content never in Doctor Report or User Report under any circumstances. |
| **No cure/treat/reverse language** | Permitted: support / improve / restore / stabilise. Forbidden: cure / treat / reverse / eliminate / guarantee. |
| **No diagnosis language** | Patient sections never name a clinical condition directly in patient-facing fields. "Hormonal Balance Support" not "PCOS Mode". |
| **Sealed blocks never visible to patient** | Internal blocks in Sections 01, 05, 13, 16 must be hidden from patient view via CSS or conditional rendering. |
| **Protein target always calculated** | Never generic. Mifflin-St Jeor + TDEE + Clinical RB multiplier based on patient data. Show result only, not formula. |

---

## Design Reference

- Nupur Siyal (UV-2026-0002) is the locked visual and structural reference
- Font stack: Playfair Display + Syne + Lora (patient sections) · JetBrains Mono (internal sealed blocks)
- Colors: Forest green `#1A4A3A` + Terracotta `#C4603A` + Gold `#B5893A` + Cream `#FBF9F4`
- Section 17 barrier: Black `#111111` full-width divider

---

## Files Required

| File | Purpose |
|---|---|
| `UVERAA_IPD_REPORT_SKILL.md` | This file |
| `ipd_template.js` | Frozen HTML layout — update to v2.0 (patient-hybrid) |
| `generate_ipd.js` | IPD generator |
| `UVERAA_ESI_SECTION17_SKILL.md` | Section 17 spec |
| `patient_UV-2026-0001_RahulMehta.json` | Canonical patient JSON schema |
| `Uveraa_SKU_Master_List.xlsx` | Live COGS + User Display Name + Sub Text source |
| `UVERAA_PRICING_RULEBOOK_V11.docx` | Live pricing variables source |
| `IPD_UV-2026-0002_NupurSiyal.json` | Locked format reference schema |

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial locked template — internal-only format |
| v1.1 | March 2026 | Pipeline architecture — pricing engine, parity enforcement |
| v2.0 | March 2026 | Patient-hybrid format. Nupur Siyal (UV-2026-0002) as format reference. Sections 01–16 patient-facing. Section 17 sealed ESI appendix. Sealed internal blocks in Sections 01, 05, 13, 16. |

---

*Uveraa IPD Engine · v2.0 · March 2026*
*Patient-hybrid format. Internal clinical data sealed. Patient-facing content governed.*
*All pricing variables live from UVERAA_PRICING_RULEBOOK_V11.docx.*
*All COGS and display names live from Uveraa_SKU_Master_List.xlsx.*
