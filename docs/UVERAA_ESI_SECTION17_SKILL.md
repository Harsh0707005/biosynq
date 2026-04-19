# UVERAA — SECTION 17: EXTERNAL SUPPLEMENT INTELLIGENCE (ESI)
## SKU Gap Analysis Engine · IPD-Only Section
## Status: PRODUCTION · Version 1.0 · March 2026
## Audience: Internal only — Founder + Product Team. Never expose downstream.

---

## What This Section Is

Section 17 is a **read-only intelligence layer** appended to every IPD.

It does NOT modify the patient's supplement stack.
It does NOT feed the pricing engine.
It does NOT appear in the Doctor Report or User PDF.

Its purpose is twofold:

**1. Clinical Completeness Scan**
Ensures no clinically supported supplement for this patient was excluded *purely* because Uveraa doesn't stock it. Every supplement gap is logged here for clinical review and future stack consideration.

**2. Product Roadmap Signal**
Surfaces real, patient-validated demand for supplements not yet in the SKU Master — telling the founder exactly which SKUs to prioritize sourcing next.

---

## Architecture: Where Section 17 Fits

```
patient_UV-XXXX_Name.json
         ↓
  [pipeline.py runs normally — Sections 1–16 generated as usual]
         ↓
  [Section 17 engine: ESI scanner]
         ↓
  Cross-reference patient clinical profile →
         Layer A: All 5 Uveraa framework files
         Layer B: Evidence-based external nutraceuticals
         ↓
  Filter: Keep only signals where supplement is NOT in SKU Master (Phase 1 OR Phase 2)
         ↓
  Output: Section 17 table — FOR INTERNAL USE ONLY
         ↓
  Audit log entry added to Section 15 → "ESI scan completed · X gaps found"
```

---

## The Two Scanning Layers

### Layer A — Framework Scan (Internal)

Scans all 5 Uveraa framework documents for supplement mentions that have NO corresponding skuCode in the SKU Master.

| Framework | What to Scan For |
|---|---|
| `UVERAA_-_CLINICAL_RULE_BOOK.docx` | Supplements mentioned as conditionally indicated, or noted as "not in Phase 1" or "deferred" |
| `UVERAA_LAB_INTERPRETATION___NORMALIZATION_RULEBOOK.docx` | Supplements mentioned for specific biomarker abnormalities that aren't in the patient's assigned stack |
| `UVERAA_-_BODY_SCORE_ENGINE.docx` | Domain-specific supplements noted but not stockable, or referenced as "Phase 2 candidates" |
| `UVERAA_-_DIETARY_RULEBOOK.docx` | Diet-pattern-specific supplements (e.g., specific vegan deficiency corrections) not in current stack |
| `UVERAA_QUESTIONNAIRE_SCORING_MAP.docx` | Lifestyle- or symptom-triggered supplements that scoring map references but aren't in SKU Master |

**Matching rule for Layer A:**
A signal is generated only when ALL THREE of these are true:
1. The supplement is mentioned in a framework file as clinically relevant
2. A specific patient data point (biomarker, index score, mode, domain score, questionnaire response) meets the trigger threshold in that framework
3. The supplement has no matching `skuCode` in `Uveraa_SKU_Master_List.xlsx` (Phase 1 or Phase 2 sheets)

### Layer B — Evidence Scan (External)

Based on the patient's condition profile — their biomarkers, active modes, severity indices, and body score domains — Claude generates evidence-backed supplement recommendations that exist in peer-reviewed nutraceutical literature but are NOT referenced in any Uveraa framework file AND are NOT in the SKU Master.

**Layer B trigger criteria:**
- Any biomarker flagged red or amber AND no SKU in master addresses that marker
- Any severity index Band ≥ 3 AND domain not fully addressed by existing stack
- Any active mode with known adjunct supplements not in the stack
- Any combination of patient conditions that has validated nutraceutical evidence (e.g., pre-diabetic + high inflammation = Berberine signal)

**Evidence Level Classification:**
| Level | Criteria |
|---|---|
| **Strong** | Multiple RCTs, meta-analyses, or established clinical use (e.g., Berberine for metabolic syndrome) |
| **Moderate** | Single RCTs or consistent observational data with mechanistic plausibility |
| **Emerging** | Mechanistic rationale + early-stage human trials; not yet standard of care |

---

## Section 17 — Display Format (IPD HTML)

### Header
```
SECTION 17 · EXTERNAL SUPPLEMENT INTELLIGENCE — SKU GAP ANALYSIS
Badge: [FOUNDER + PRODUCT TEAM ONLY — NEVER IN DOCTOR REPORT OR USER PDF]
```

### Sub-section A: Framework-Sourced Gaps
Table columns:
| Column | Description |
|---|---|
| Supplement | Generic name + form + dose range |
| Framework Source | Which rulebook flagged this + section reference |
| Patient Trigger | Exact data point from this patient that activates the signal |
| Category | Adaptogen / Metabolic / Gut / Sleep / Cognitive / Hormonal / Anti-Inflammatory / Vitamin-Mineral / Specialty |
| Evidence Level | Strong / Moderate / Emerging |
| SKU Gap Type | NOT IN MASTER / PHASE 2 ONLY / NO SUPPLIER |
| Priority | 🔴 High / 🟡 Medium / 🟢 Low |
| Founder Action | Specific action (e.g., "Source for Phase 1" / "Add to Phase 2" / "Clinical review required") |

### Sub-section B: Evidence-Based External Signals
Same table structure as Sub-section A, but:
- Framework Source column → replaced with "Evidence Base" (citation summary or study type)
- Patient Trigger is still required — no generic recommendations permitted

### Summary Bar (at bottom of Section 17)
```
Total Gaps Identified | Layer A Signals | Layer B Signals | High Priority | Phase 2 Eligible | New SKU Required
```

---

## JSON Schema: New Field

Add to `patient_UV-XXXX_Name.json` as the last field before `metadata`:

```json
"externalSupplementSignals": [
  {
    "signalId": "ESI-001",
    "supplementName": "Berberine HCl (500 mg)",
    "scanLayer": "B",
    "scanSource": "Evidence-Based: Metabolic + Pre-Diabetic profile",
    "evidenceBase": "Multiple RCTs: Yin et al. 2008, Zhang et al. 2010; meta-analysis: Dong et al. 2012",
    "patientTrigger": "HbA1c 5.9% (pre-diabetic), MLI Band 3, fasting glucose elevated, hs-CRP 2.8 mg/L",
    "category": "Metabolic",
    "evidenceLevel": "Strong",
    "skuGapType": "NOT_IN_MASTER",
    "priorityFlag": "High",
    "founderAction": "Source for Phase 1 — strong evidence + high patient demand archetype",
    "clinicalNote": "Clinically validated insulin sensitizer; AMPK activator; adjunct to diet for pre-diabetes",
    "safetyNote": "Generally well-tolerated. GI side effects at high doses. Check metformin interaction if prescribed."
  },
  {
    "signalId": "ESI-002",
    "supplementName": "Alpha Lipoic Acid (600 mg)",
    "scanLayer": "A",
    "scanSource": "UVERAA_LAB_INTERPRETATION_RULEBOOK.docx § Metabolic Markers — referenced as adjunct for HbA1c management",
    "evidenceBase": "Clinical RB reference + external RCT support",
    "patientTrigger": "HbA1c 5.9%, Metabolic mode adjacent (below threshold but borderline)",
    "category": "Metabolic",
    "evidenceLevel": "Moderate",
    "skuGapType": "NOT_IN_MASTER",
    "priorityFlag": "Medium",
    "founderAction": "Add to Phase 2 — evaluate bundling with Berberine for Metabolic Mode pack",
    "clinicalNote": "Antioxidant + insulin mimetic. Particularly useful for neuropathy risk prevention.",
    "safetyNote": "Generally safe. Monitor in thyroid conditions."
  }
]
```

---

## Signal Generation Rules (Claude Must Follow)

### Rule 1 — Patient-specificity is mandatory
Every signal must have a `patientTrigger` that references actual numbers from this patient's data. Generic triggers like "patient has inflammation" are REJECTED. Correct format: "hs-CRP 2.8 mg/L (Uveraa amber threshold: >1.5 mg/L), ILI Band 3".

### Rule 2 — No redundancy with existing stack
If a supplement is already assigned to this patient's stack (Sections 07+08), it MUST NOT appear in Section 17. Check `supplements` array before generating any signal.

### Rule 3 — No redundancy with Phase 2 unless Phase 2 is flagged
If a supplement is in Phase 2 of the SKU Master, it may appear in Section 17 with `skuGapType: "PHASE_2_ONLY"` — but only if it's clinically indicated for this patient and not yet available to them.

### Rule 4 — Minimum 3, Maximum 12 signals per IPD
Section 17 must always have at least 3 signals (never empty). If clinical profile is very simple and fewer gaps exist, note it explicitly: "Minimal gap profile — patient's conditions are well-covered by current SKU Master."
Hard cap at 12 to prevent signal noise. Prioritize by patient relevance, not alphabetically.

### Rule 5 — Safety notes are mandatory for all Layer B signals
Every Layer B signal must include a `safetyNote` summarizing key contraindications or interaction risks. This is not optional.

### Rule 6 — Priority assignment criteria
```
High   → Strong evidence + directly addresses patient's primary condition/mode
Medium → Moderate evidence OR addresses secondary condition
Low    → Emerging evidence OR low patient-relevance but long-term interest
```

### Rule 7 — Founder Action must be specific
Avoid vague actions. Correct examples:
- "Source for Phase 1 — replaces current gap in Metabolic Mode coverage"
- "Add to Phase 2 — evaluate for PCOS Mode bundle"
- "Clinical review required before sourcing — limited Indian market data"
- "Do not prioritize — patient demand archetype too narrow for SKU investment"

---

## What Section 17 Never Does

| Forbidden | Reason |
|---|---|
| Modifies supplement stack | Stack is locked in Sections 07+08. ESI is observational only. |
| Affects pricing | Pricing engine reads stack only. ESI signals have no cost. |
| Appears in Doctor Report | Doctor reviews the assigned stack. ESI is product intelligence, not clinical instruction. |
| Appears in User PDF | User sees only their prescribed stack. ESI is internal only. |
| Contains dosage recommendations | Clinical dosages for un-stocked supplements are product team's decision, not patient-facing data. |
| Replaces clinical judgment | ESI is an input to product roadmap decisions, never to clinical decisions. |

---

## IPD HTML — Section 17 Code Snippet

Insert this after Section 16 and before the footer:

```html
<!-- ══ 17: EXTERNAL SUPPLEMENT INTELLIGENCE ══ -->
<div class="sec" style="margin-top:16px">
  <div class="sec-hd">
    <span class="sec-num">17</span>
    <span class="sec-title">External Supplement Intelligence — SKU Gap Analysis</span>
    <span class="sec-badge" style="background:#2D1B00;color:#FFB347">FOUNDER + PRODUCT ONLY</span>
  </div>

  <!-- ESI SUMMARY BAR -->
  <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:2px;margin-bottom:6px">
    <div class="kv"><div class="kv-l">Total Signals</div><div class="kv-v hi">[N]</div></div>
    <div class="kv"><div class="kv-l">Layer A (Framework)</div><div class="kv-v">[N]</div></div>
    <div class="kv"><div class="kv-l">Layer B (External)</div><div class="kv-v">[N]</div></div>
    <div class="kv"><div class="kv-l">High Priority</div><div class="kv-v red">[N]</div></div>
    <div class="kv"><div class="kv-l">Phase 2 Eligible</div><div class="kv-v amber">[N]</div></div>
    <div class="kv"><div class="kv-l">New SKU Required</div><div class="kv-v hi">[N]</div></div>
  </div>

  <!-- LAYER A TABLE -->
  <div style="font-family:var(--mono);font-size:8px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:var(--ink-xs);padding:4px 0 2px;margin-top:4px">
    LAYER A — FRAMEWORK-SOURCED SIGNALS (referenced in Uveraa rulebooks, not in SKU Master)
  </div>
  <table style="margin-bottom:6px">
    <thead>
      <tr>
        <th style="width:16%">Supplement</th>
        <th style="width:14%">Framework Source</th>
        <th style="width:18%">Patient Trigger</th>
        <th style="width:9%">Category</th>
        <th style="width:8%">Evidence</th>
        <th style="width:10%">SKU Gap</th>
        <th style="width:7%">Priority</th>
        <th>Founder Action</th>
      </tr>
    </thead>
    <tbody>
      <!-- Rows injected per patient -->
      <tr>
        <td class="m bold">[Supplement Name]</td>
        <td style="font-size:9.5px">[Framework + §]</td>
        <td style="font-size:9.5px">[Exact patient data point]</td>
        <td><span class="f f-a">[Category]</span></td>
        <td class="green bold">[Level]</td>
        <td class="amber bold">[Gap Type]</td>
        <td class="red bold">[🔴 High]</td>
        <td style="font-size:9.5px">[Action text]</td>
      </tr>
    </tbody>
  </table>

  <!-- LAYER B TABLE -->
  <div style="font-family:var(--mono);font-size:8px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:var(--ink-xs);padding:4px 0 2px;margin-top:4px">
    LAYER B — EVIDENCE-BASED EXTERNAL SIGNALS (clinical literature; not in any Uveraa framework)
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:16%">Supplement</th>
        <th style="width:14%">Evidence Base</th>
        <th style="width:18%">Patient Trigger</th>
        <th style="width:9%">Category</th>
        <th style="width:8%">Evidence</th>
        <th style="width:10%">SKU Gap</th>
        <th style="width:7%">Priority</th>
        <th>Founder Action + Safety Note</th>
      </tr>
    </thead>
    <tbody>
      <!-- Rows injected per patient -->
      <tr>
        <td class="m bold">[Supplement Name]</td>
        <td style="font-size:9.5px">[Study type + reference]</td>
        <td style="font-size:9.5px">[Exact patient data point]</td>
        <td><span class="f f-a">[Category]</span></td>
        <td class="green bold">[Level]</td>
        <td class="amber bold">[Gap Type]</td>
        <td class="amber bold">[🟡 Medium]</td>
        <td style="font-size:9.5px">[Action] · ⚠ [Safety note]</td>
      </tr>
    </tbody>
  </table>

  <!-- INTERNAL NOTE -->
  <div style="margin-top:6px;padding:6px 10px;background:rgba(45,27,0,0.04);border-left:3px solid #FFB347;font-family:var(--mono);font-size:9px;color:var(--ink-m);line-height:1.6">
    <strong>ESI Governance:</strong> Signals in this section are product intelligence inputs only.
    They do not modify the patient's stack, pricing, or clinical documents.
    No signal may be presented to the patient or doctor without first being validated,
    sourced, and added to the SKU Master and Clinical Rulebook by the Uveraa product team.
    All sourcing decisions require founder sign-off before pipeline inclusion.
  </div>
</div>
```

---

## Audit Trail Entry (Section 15)

When Section 17 is generated, add this audit log row to Section 15:

```
[TIMESTAMP] · SYSTEM · ESI scan completed · [N] total signals · [N] Layer A + [N] Layer B · [N] High priority gaps · SKU gap scan v1.0
```

---

## Command to Generate with Section 17

Add this to the standard IPD generation command:

```
12. Run ESI scan (Section 17):
    a. Cross-reference patient biomarkers, indices, modes, and domain scores against all 5 framework files.
    b. Generate Layer A signals: supplements referenced in frameworks that are not in SKU Master.
    c. Generate Layer B signals: evidence-backed nutraceuticals relevant to THIS patient's specific condition profile, not in any framework or SKU Master.
    d. Apply all 7 signal generation rules (ESI Skill §Signal Generation Rules).
    e. Include minimum 3, maximum 12 signals total. Prioritize by patient relevance.
    f. Add ESI audit log entry to Section 15.
    g. This section NEVER flows downstream. Not in Doctor Report. Not in User PDF.
```

---

## Files This Skill Requires (in Project Knowledge)

| File | Purpose |
|---|---|
| `UVERAA_ESI_SECTION17_SKILL.md` | This file |
| `UVERAA_-_CLINICAL_RULE_BOOK.docx` | Layer A scan source |
| `UVERAA_LAB_INTERPRETATION___NORMALIZATION_RULEBOOK.docx` | Layer A scan source |
| `UVERAA_-_BODY_SCORE_ENGINE.docx` | Layer A scan source |
| `UVERAA_-_DIETARY_RULEBOOK.docx` | Layer A scan source |
| `UVERAA_QUESTIONNAIRE_SCORING_MAP.docx` | Layer A scan source |
| `Uveraa_SKU_Master_List.xlsx` | Gap filter — check Phase 1 + Phase 2 sheets |
| `patient_UV-XXXX_Name.json` | Patient data for trigger matching |

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial release — Layer A + Layer B dual-scan architecture |

---

*Uveraa ESI Engine · Section 17 · Skill v1.0 · March 2026*
*Internal document — never distribute externally.*
*This section is product intelligence. It is not clinical advice.*
*No supplement in Section 17 may be given to a patient without full pipeline inclusion.*
