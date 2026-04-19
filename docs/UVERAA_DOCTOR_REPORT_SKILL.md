# UVERAA — DOCTOR REPORT GENERATION SKILL
## Status: PRODUCTION LOCKED · Version 4.0 · March 2026
## Format: Nupur's Narrative Format · Digital Approval Block
## Supersedes: v3.0 (Structured 10-Section Template)
## Audience: Physician only. Never distribute to patients or third parties.

---

## What Changed in v4.0

- **Format replaced**: Old 10-section structured template (doctor_template_v2.js) replaced by Nupur's narrative clinical document format
- **Approval block**: New `DOCTOR_APPROVAL` block with digital timestamp replaces old blank sign-off fields
- **Structure**: Narrative prose sections replace dense clinical tables as the primary format. Clinical tables preserved inside sections where physicians need them (biomarkers, interactions, dosage detail)
- **UVERAA_ENGINE_LOGIC**: Lives in IPD Section 16 sealed block only. Not in Doctor Report.
- **Section 17 (ESI)**: Never in Doctor Report. IPD internal appendix only.

Format reference: `DOCTOR_REPORT_UV-2026-0002_NupurSiyal.json`

---

## Architecture

```
patient_UV-XXXX_Name.json   (clinical inputs — no pricing)
          ↓
pipeline.py                 (injects _pricing block)
          ↓
generate_doctor_report_v2.js
          ↓
DR_UV-XXXX_Name.html        (this document)
```

The Doctor Report never recalculates anything. All values pulled from patient JSON. Parity enforced by pipeline.

---

## The 9 Mandatory Sections

All 9 sections must be present in every Doctor Report. No exceptions.

| # | Section Title | Key Contents |
|---|---|---|
| 01 | Clinical Assessment | Patient summary · risk assessment · clinical opportunity · suitability note |
| 02 | Biomarker Analysis | Per-marker narrative: value · reference range · clinical significance · pathophysiology · clinical implications · intervention · expected improvement · safety |
| 03 | Medication Interaction Analysis | Current medications · per-supplement interaction check · mechanism · timing advisory · final safety status |
| 04 | Dosage Rationale | Per-supplement: why this form · why this dose · evidence base · safety ceiling · duration logic |
| 05 | Recommended Supplement Stack | Full dosages (mg/IU/mcg/CFU) visible · skuCode · timing · food requirement · clinical trigger · duration alert |
| 06 | Booster Recommendation Summary | Booster eligibility · trigger · default action · physician note |
| 07 | Clinical Monitoring Plan | Day 0 baseline · Day 30 check · Day 60 retest · Day 90 full assessment · safety monitoring |
| 08 | Clinical Notes for Doctor | Suitability · adherence prediction · expected outcomes · risk factors · follow-up frequency |
| 09 | Before Approval Checklist + Doctor Approval | Pre-approval checklist items · DOCTOR_APPROVAL block with digital timestamp |

---

## Section 02 — Biomarker Analysis Format

Each flagged biomarker gets its own narrative block:

```
[MARKER NAME]
  value           : [X] [unit]
  reference_range : [range] ([label])
  clinical_significance: [CRITICAL / LOW / ELEVATED / SUBOPTIMAL / NORMAL]
  pathophysiology : [1-2 sentences on mechanism/cause]
  clinical_implications: [bullet list — 3–5 points]
  intervention    : [what's being done and why this dose/form]
  expected_improvement: [Day 30 / Day 60 / Day 90 targets]
  safety          : [safety note for this supplement at assigned dose]
```

Normal markers get a single-line entry: `[Marker]: [value] [unit] — Normal. No intervention.`

---

## Section 03 — Medication Interaction Analysis Format

```
current_medication:
  drug      : [name (brand name)]
  indication: [condition]
  dosage    : [dose + frequency]
  timing    : [when patient takes it]

interaction_check:
  [supplement_name]:
    potential_interaction : [None documented / [specific concern]]
    mechanism             : [pharmacokinetic or pharmacodynamic explanation]
    recommendation        : [SAFE / CAUTION / CONTRAINDICATED] + timing note if any

final_safety: [overall statement]
```

Anticoagulant flag active → mandatory interaction notes for Omega-3, K2, Curcumin, Ginkgo, Ginger.

---

## Section 05 — Supplement Stack (Dosages Visible)

This is the **only document** where exact dosages (mg/IU/mcg/CFU) appear. Mandatory. Never suppress.

Each supplement card:

```
[sku_code]  [internal_name]  [trigger_class]
  Dosage       : [exact mg/IU/mcg/CFU]
  Form         : [tablet / capsule / powder sachet]
  Timing       : [morning / evening / split]
  Food req.    : [required food context]
  Frequency    : [once daily / twice daily]
  Duration     : [X days / ongoing]
  Trigger      : [clinical trigger — lab value or index band]
  Alert        : [durationAlert text — render in amber if set]
```

Compact summary table below all cards:
| SKU Code | Display Name | Dosage | Timing | Duration | Trigger Class |

---

## Section 09 — Before Approval Checklist + DOCTOR_APPROVAL Block

### Before Approval Checklist

Generate dynamically based on patient's clinical profile. Standard items:

- [ ] Blood work interpreted correctly against Uveraa Lab RB v1.0 thresholds
- [ ] No drug interactions identified (or flagged and addressed)
- [ ] All dosages within safe ranges for this patient
- [ ] Supplement quality verified (pharmaceutical grade per SKU Master)
- [ ] MVM cumulative overlap checked (Iron, Zinc, Folate totals against ULs)
- [ ] Biotin pre-lab pause advisory added if UV-BIOTIN-5000MCG assigned
- [ ] Soy isoflavone timing advisory added if female + thyroid + Women's MVM
- [ ] Duration locks respected (per Clinical RB v1.2)
- [ ] Renal Gate check passed (eGFR ≥ 60 or CKD flag reviewed)
- [ ] Escalation Mode checked — User Report blocked if active
- [ ] Monitoring plan established (Day 30 / 60 / 90)

Add patient-specific checklist items for any active modes (PCOS, Liver L1/L2, Fertility, Metabolic, Anticoagulant).

### DOCTOR_APPROVAL Block (Mandatory — Always Last)

```json
"DOCTOR_APPROVAL": {
  "doctor_name"           : "[Dr. Full Name]",
  "doctor_license"        : "[Registration Number]",
  "doctor_specialty"      : "[Specialty]",
  "approval_date"         : "[YYYY-MM-DD]",
  "approval_timestamp"    : "[ISO 8601 — e.g. 2026-03-20T14:00:00Z]",
  "approval_status"       : "[ ] APPROVED / [ ] APPROVED WITH MODIFICATIONS / [ ] REJECTED",
  "modifications_made"    : "[Describe any stack changes, or 'None']",
  "rejection_reason"      : "[If rejected — reason. Otherwise null.]",
  "doctor_signature"      : "Digitally signed — system verification required for legal validity",
  "validity"              : "Valid for 90 days (Month 1–3). Day 90 reassessment required.",
  "user_report_released"  : false
}
```

`user_report_released` defaults to `false`. Only set to `true` after approval_status is confirmed APPROVED or APPROVED WITH MODIFICATIONS. If `rejection_reason` is set, `user_report_released` remains `false` and pipeline blocks User Report generation.

---

## Hard Governance Rules

| Rule | Detail |
|---|---|
| **Full dosages always shown** | mg/IU/mcg/CFU in Section 05 — mandatory. Never suppress. This is the only document where they appear. |
| **No pricing or business logic** | COGS, gross margin, MRP calculation — never shown. Exception: `_pricing.finalMRP` may appear in Section 08 for plan tier reference only. |
| **No marketing language** | Support / restore / improve are user-facing words. Doctor Report: clinical language only. |
| **Body Score in patient banner only** | Not in any section body. Domain scores not shown. |
| **ESI Section 17 never included** | IPD internal appendix only. Non-negotiable. |
| **Uveraa Engine Logic not included** | Lives in IPD Section 16 sealed block only. Not in Doctor Report. |
| **DOCTOR_APPROVAL block always last** | Always Section 09. Always present. Never pre-filled (except doctor_name if auto-populated from account). |
| **user_report_released = false at generation** | Pipeline sets to true only after valid approval. |
| **Escalation blocks User Report** | `modes.escalation.active = true` → escalation banner in Section 01 + User Report blocked. |
| **Modification protocol mandatory** | Any stack change → new IPD version → re-run pricing → re-run doctor review. Never modify in place. |
| **No recalculation** | Pull all values from patient JSON. Never recompute scores, modes, or pricing here. |

---

## Patient Banner Strip (Top of Document)

7 cells — same as IPD:
Patient · User ID · Age/Sex · BMI/Waist · Body Score · Active Modes · Review SLA

Review SLA:
- Standard: 24 hours (no escalation)
- Escalation: 6 hours (escalation.active = true)

---

## Design Reference

- Nupur Siyal Doctor Report (`DOCTOR_REPORT_UV-2026-0002_NupurSiyal.json`) is the locked format reference
- Font: JetBrains Mono (data) + DM Sans (body prose)
- Header bar: Forest green `#1A4A3A`
- Sections: Narrative prose blocks with embedded clinical detail
- Print-optimised: Page break after Section 04 (Dosage Rationale) · after Section 06 (Booster Summary)

---

## Files Required

| File | Purpose | Action |
|---|---|---|
| `UVERAA_DOCTOR_REPORT_SKILL.md` | This file | Replace with v4.0 |
| `doctor_template_v2.js` | Old structured template | Archive — do not delete |
| `generate_doctor_report_v2.js` | Doctor Report engine | Update to render new format |
| `patient_UV-2026-0001_RahulMehta.json` | Canonical schema reference | Keep |
| `DOCTOR_REPORT_UV-2026-0002_NupurSiyal.json` | Locked format reference | Add to project |
| `Uveraa_SKU_Master_List.xlsx` | SKU validation | Keep |
| `pipeline.py` | Upstream — injects _pricing | Keep |

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial template |
| v2.0 | March 2026 | Pipeline architecture |
| v3.0 | March 2026 | doctor_template_v2.js locked · 10-section format · indexTriggers required |
| v4.0 | March 2026 | Format replaced by Nupur's narrative structure. DOCTOR_APPROVAL block with digital timestamp. UVERAA_ENGINE_LOGIC moved to IPD §16 sealed block. 9 sections. |

---

*Uveraa Doctor Report Engine · Skill v4.0 · March 2026*
*Physician use only. Never distribute to patients or third parties.*
*Section 17 ESI: never included in this document.*
