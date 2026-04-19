# UVERAA — USER REPORT GENERATION SKILL
## Status: PRODUCTION LOCKED · Version 3.0 · March 2026
## Format: Nupur's Format (UV-2026-0002) + 5 Locked Amendments
## Supersedes: v2.0

---

## What Changed in v3.0

Base format is now **Nupur Siyal (UV-2026-0002)**'s User Report structure. Five locked amendments applied on top. Everything else in Nupur's format is frozen as-is.

Reference file: `USER_REPORT_UV-2026-0002_NupurSiyal.json`

---

## The 5 Locked Amendments

### Amendment 1 — Supplement Display Names

In the supplement stack section, supplement names are pulled exclusively from the `User Display Name` column of `Uveraa_SKU_Master_List.xlsx`.

- **Column used**: `User Display Name`
- **Card subtitle**: `Sub Text` column from SKU Master
- **Never use**: Internal SKU code, ingredient name, or any dosage value
- **Never show**: mg / IU / mcg / CFU / g anywhere in supplement cards

Example mappings:
| Internal SKU Name | User Display Name (shown) | Sub Text (subtitle) |
|---|---|---|
| Vitamin D3 2000 IU + K2-7: 50 mcg | Vitamin D – Hormonal Support | Supports metabolic balance |
| Ashwagandha KSM-66 (600 mg) | Ashwagandha – Stress Support | Supports stress resilience |
| PCOS Support (Myo-Inositol + D-Chiro + NAC) | Inositol Blend – Hormonal Support | Supports hormonal balance |
| ALGAL - EPA 150 + DHA 250 | Omega-3 – Plant-Based Support | 100% plant-sourced essential fatty acids |

Every supplement in the stack must have its User Display Name verified against the SKU Master before generating. Pipeline fails if any skuCode has no matching User Display Name.

### Amendment 2 — Section Title Rename

`YOUR_THREE_PRIORITIES` (Nupur's original title: "Core Biological Observations") is renamed:

**"What Your Blood Work Revealed"**

Content structure unchanged. Only the section title changes.

### Amendment 3 — Two Sections Kept Separate, in Sequence

The report contains **two distinct sections** that must not be merged:

**Section: "What Your Blood Work Revealed"** (findings)
- Ranked priority deficiencies
- Current lab values (no dosages — supplement intervention described by name only)
- Normal ranges
- Plain-language impact on how the patient feels
- 90-day target values

**Section: "Your Clinical Focus Areas"** (interventions)
- Active modes/clinical signals explained in patient language
- Each focus area: icon + heading + 3–4 sentence narrative
- Mode language reworded: "PCOS Mode" → "Hormonal Balance Support", "Metabolic Mode" → "Metabolic Optimisation", "Liver Support Mode" → "Liver Wellness Support", "Escalation Mode" → "Clinical Review Recommended"
- No dosages
- Supportive, forward-looking tone

Section order: "What Your Blood Work Revealed" **always precedes** "Your Clinical Focus Areas". Never reversed, never merged.

### Amendment 4 — Nutrition & Lifestyle Guide

Nupur's original Section 08 (Meal Integration Guide) and Section 10 (Lifestyle Optimization) are **replaced** by a single unified section:

**"Your Nutrition & Lifestyle Guide"**

Mandatory subsections in order:

**1. Your Protein Target**
Calculated using Mifflin-St Jeor + TDEE + Clinical RB v1.1 protein multiplier.
Display format: "Your protein target: XX grams per day (~X.X g/kg body weight)"
Follow with 1 sentence on why protein matters for this patient's specific clinical signals.
No formula shown. No decimal precision beyond one place.

**2. Prioritise Daily**
5–6 directives. Format: `→ [food or habit] — [1-sentence why specific to patient]`
Must be patient-specific: driven by diet type, deficiency profile, and active modes.
Not generic. Every item must trace to a clinical signal.

Examples of correct directives:
- `→ Paneer, Greek yogurt, tofu, moong dal — primary protein sources for your daily target`
- `→ Flax seeds, chia seeds, walnuts — plant Omega-3 bridge while supplement works`
- `→ Fermented curd daily — supports your probiotic protocol and microbiome repair`

**3. Reduce or Avoid**
4–5 items. Same format and specificity standard.

Examples:
- `→ Refined flour and maida-based foods — PCOS and metabolic management`
- `→ Sugary beverages — glycaemic spike risk given pre-diabetic range`

**4. Daily Lifestyle Shifts**
4–6 behavioural directives. Driven by active severity indices (SSI for sleep, TSI for stress, ESI for energy, MLI for metabolic).

Examples:
- `→ Post-meal 10-min walk — directly supports your hormonal balance protocol`
- `→ Caffeine before 2 PM only — improves sleep onset (your SSI Band 3 signal)`
- `→ Hydration target: X litres/day — currently [patient's reported intake]`

**5. Supplement Timing Notes**
2–3 key pairing notes. Plain language. No dosages.

Examples:
- `→ Take your Iron supplement with a Vitamin C-rich food for better absorption`
- `→ Vitamin D needs fat to absorb — always take with breakfast that contains ghee, yogurt, or oil`
- `→ Take your probiotic before food, not after`

### Amendment 5 — Dosage Governance

No dosages anywhere in the User Report.

This applies to:
- Supplement card names and subtitles
- "What We're Fixing" descriptions in the Blood Work section
- Supplement timing and food pairing notes
- The Clinical Focus Areas section
- The 90-Day Journey narrative
- FAQs
- Every other section

`mg / IU / mcg / CFU / g` are forbidden in every patient-visible field. Zero exceptions.

---

## Full Section Order (Nupur's Format + Amendments)

| # | Section Title | Source |
|---|---|---|
| — | Cover Page | Nupur |
| 01 | Your Body Score | Nupur |
| 02 | What Your Blood Work Revealed | Nupur (renamed via Amendment 2) |
| 03 | Your Clinical Focus Areas | Amendment 3 (new section) |
| 04 | Your Personalized Nutrient System | Nupur (Amendment 1: User Display Names) |
| 05 | Your Daily Protocol | Nupur |
| 06 | Your 90-Day Journey | Nupur |
| 07 | Your Nutrition & Lifestyle Guide | Amendment 4 (replaces Nupur's 08+10) |
| 08 | Drug & Supplement Interaction Check | Nupur (was Section 09) |
| 09 | Tracking Your Results | Nupur (was Section 11) |
| 10 | Your Support System | Nupur (was Section 12) |
| 11 | Guarantee & Refund Policy | Nupur (was Section 13) |
| 12 | Month 2 & 3 Adaptation Preview | Nupur (was Section 15) |
| 13 | Frequently Asked Questions | Nupur (was Section 16) |
| 14 | Doctor Signature | Nupur |

Note: Nupur's Section 14 (Personalization Model) and Section 17 (ESI/internal) are removed from the User Report. These live in the IPD.

---

## Hard Governance Rules

| Rule | Detail |
|---|---|
| **No dosages anywhere** | mg / IU / mcg / CFU / g in no patient-visible field. Zero exceptions. |
| **User Display Name mandatory** | Every supplement must use SKU Master `User Display Name`. |
| **Sub Text as card subtitle** | SKU Master `Sub Text` maps to supplement card subtitle. Never a custom string. |
| **Section 03 before Section 04** | Blood work findings always precede clinical focus areas. Never reversed. |
| **Sections never merged** | "What Your Blood Work Revealed" and "Your Clinical Focus Areas" always remain separate sections. |
| **Nutrition section is unified** | No standalone meal integration or lifestyle optimization sections. All in one "Nutrition & Lifestyle Guide". |
| **No Section 17 ESI** | Never in User Report. IPD internal appendix only. |
| **No diagnosis language** | Patient sections never name a clinical condition directly. "Hormonal Balance Support" not "PCOS". "Liver Wellness Support" not "Liver L1 Mode". |
| **No cure/treat/reverse language** | Permitted: support / improve / restore / stabilise. Forbidden: cure / treat / reverse / eliminate / guarantee outcomes. |
| **No report before doctor sign-off** | `DOCTOR_APPROVAL.user_report_released` must be `true` in the patient JSON. Pipeline blocks if `false`. Non-negotiable. |
| **Escalation blocks User Report** | `modes.escalation.active = true` → User Report cannot generate. Doctor must approve and resolve escalation first. |
| **Protein target always calculated** | Never a generic statement. Patient-specific. Shows result only, not formula. |
| **Pricing shows finalMRP only** | Pull from `_pricing.finalMRP`. Never show COGS, GM%, or pricing math. |

---

## What the User Report Never Contains

- Any dosage value (mg, IU, mcg, CFU, g) — zero exceptions
- Internal SKU codes
- Body Score domain weights
- Severity index scores or bands (ESI, SSI, TSI, GSI, MLI, ILI, HRI)
- COGS, gross margin, pricing engine math
- Clinical mode names (PCOS Mode, Liver L1, Escalation Mode, etc.)
- Section 17 ESI content
- Biosynq engine algorithm details

---

## Design Reference

- `USER_REPORT_UV-2026-0002_NupurSiyal.json` — locked format reference
- Fonts: Playfair Display (headings) + Syne (UI labels) + Lora (body text)
- Colors: Forest green `#1A4A3A` + Terracotta `#C4603A` + Gold `#B5893A` + Cream `#FBF9F4`
- Supplement cards: User Display Name prominent, Sub Text italic, timing label in terracotta

---

## Files Required

| File | Purpose | Action |
|---|---|---|
| `UVERAA_REPORT_GENERATION_SKILL.md` | This file | Replace with v3.0 |
| `template.js` | Old template — archive | Archive, do not delete |
| `generate_report_v2.js` | New User Report engine | Build / update |
| `patient_UV-2026-0001_RahulMehta.json` | Canonical schema reference | Keep |
| `USER_REPORT_UV-2026-0002_NupurSiyal.json` | Locked format reference | Add to project |
| `Uveraa_SKU_Master_List.xlsx` | User Display Name + Sub Text source | Keep |
| `UVERAA_PRICING_RULEBOOK_V11.docx` | Pricing variables | Keep |
| `pipeline.py` | Master pipeline | Keep |

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial locked template |
| v2.0 | March 2026 | Pipeline architecture — pricing engine replaces manual entry |
| v3.0 | March 2026 | Base format replaced by Nupur's (UV-2026-0002). 5 amendments applied: User Display Names, section rename, two-section separation (findings + interventions), Nutrition & Lifestyle Guide unified section, dosage governance reinforced. |

---

*Uveraa User Report Engine · Skill v3.0 · March 2026*
*All pricing variables live from UVERAA_PRICING_RULEBOOK_V11.docx.*
*All display names live from Uveraa_SKU_Master_List.xlsx.*
*No hardcoded numbers. No dosages. No manual pricing. Ever.*
