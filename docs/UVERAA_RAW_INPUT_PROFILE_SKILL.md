# UVERAA — RAW INPUT PROFILE SKILL
## Status: PRODUCTION · Version 3.0 · March 2026
## Purpose: Generate dummy (or real) raw input files that feed the full IPD pipeline

---

## What This Skill Does

This skill governs the creation of `raw_UV-XXXX_Name.json` — the **zero-stage input file**
that sits before the patient JSON in the pipeline.

It captures:
- **Part A**: Raw questionnaire answers (exactly as a user would fill in the app)
- **Part B**: Raw Thyrocare blood marker results (exact lab values, no interpretation)

From this file, Claude can derive the complete `patient_UV-XXXX_Name.json`
by running the full scoring pipeline:

```
raw_UV-XXXX_Name.json         ← THIS FILE (zero-stage)
          ↓
  QSM v2.1 scoring            ← Score questionnaire → ESI / SSI / TSI / GSI / MLI / ILI / HRI
          ↓
  Lab RB v1.0 interpretation  ← Interpret blood markers → status flags + triggers
          ↓
  BSE v1.1                    ← Calculate body score + 6 domain scores + suppressors
          ↓
  Clinical RB v1.2            ← Assign supplement stack + modes + interactions
          ↓
patient_UV-XXXX_Name.json     ← Fully scored clinical input
          ↓
  pipeline.py                 ← Pricing engine → IPD → Doctor Report → User PDF
```

---

## When to Use This Skill

**Dummy testing**: When Prateek says "create a dummy user profile", Claude:
1. Reads this skill
2. Generates a realistic `raw_UV-XXXX_Name.json` with plausible answers + lab values
3. Optionally proceeds to generate the full `patient_UV-XXXX_Name.json` from it

**Real patient intake**: When a real patient fills the Uveraa app questionnaire
and their Thyrocare results come in, the ops team creates this file.
Claude then interprets it into the patient JSON.

---

## The Exact Command

### To generate a dummy profile:
```
Create a dummy Uveraa raw input profile.

Profile: [Name], [Age], [Gender], [City]
Goal: [e.g., Energy & Focus / Weight Management / Hormonal Balance]
Diet: [Vegetarian / Non-Vegetarian / Vegan]
Make the profile: [e.g., "stressed urban male with metabolic risk" / "young female with PCOS signals" / "active female with sleep issues"]

Follow UVERAA_RAW_INPUT_PROFILE_SKILL.md.
Output as raw_UV-2026-00XX_Name.json
```

### To convert a raw profile to patient JSON:
```
Convert raw input profile to Uveraa patient JSON.

Input: raw_UV-2026-00XX_Name.json
Apply: QSM v2.1 + Lab RB v1.0 + BSE v1.1 + Clinical RB v1.2
Output: patient_UV-2026-00XX_Name.json
Follow UVERAA_REPORT_GENERATION_SKILL.md for schema.
```

---

## Part A — Questionnaire Fields (Raw Answers)

These map directly to the Uveraa app screens. The questionnaire is a single unified flow (no payment wall split). All screens are completed before the plan is generated. Capture the user's exact selection.

```
IDENTITY (Screen 3)
────────────────────────────────
name                    string      Full name
age                     number      Must be ≥18
gender                  string      "Male" / "Female"
pregnantOrBreastfeeding string      "No" / "Yes" / "Not sure"  (Female only)
phone                   string      WhatsApp number (masked in dummy: "XXXXXXXXXX")
height_cm               number      Height in cm
weight_kg               number      Weight in kg
waist_cm                number      Waist circumference in cm
city                    string      City name
dietType                string      "Vegetarian" / "Eggetarian" / "Non-Vegetarian" / "Vegan"
occupation              string      e.g. "Office-based · Sedentary"

GOALS (Screen 4)
────────────────────────────────
primaryGoal             string      One of: "Energy & Focus" / "Weight Management" /
                                    "Better Sleep" / "Hormonal Balance" / "Gut Health" /
                                    "Immunity" / "Stress Relief" / "Skin & Hair" /
                                    "Muscle & Fitness" / "General Wellbeing"
secondaryGoal           string      Same options as above (different from primary)

ENERGY (Screen 5)
────────────────────────────────
q_energy_level          string      "Very low" / "Low" / "Average" / "High"
q_midday_crash          string      "Never" / "Sometimes" / "Often"
q_wake_refreshed        string      "Never" / "Sometimes" / "Often"
q_brain_fog             string      "Never" / "Sometimes" / "Often — it affects my day"
                                    ← NEW v2.1: feeds ESI secondary + B12/Thyroid pre-flag

SLEEP (Screen 6)
────────────────────────────────
q_sleep_hours           string      "Less than 5 hours" / "5-6 hours" / "6-7 hours" / "More than 7 hours"
q_sleep_quality         string      "Poor" / "Okay" / "Good"
q_trouble_falling_asleep string     "Yes" / "Sometimes" / "No"
q_wake_during_night     string      "Rarely" / "Sometimes" / "Often"
q_caffeine_per_day      string      "0-1 cups" / "2-3 cups" / "4-5 cups" / "More than 5 cups"
                                    ← NEW v2.1: universal input, feeds SSI +1 if >3 cups
q_screen_before_bed     string      "Yes — almost every night" / "Sometimes" / "Rarely or never"
                                    ← MOVED v2.1: now universal (was conditional in sleep follow-up)

STRESS (Screen 7)  — multi-select, store as array
────────────────────────────────
q_stress_symptoms       array       Any of:
                                    "I feel stressed quite often"
                                    "I find it hard to relax"
                                    "I feel anxious or overwhelmed sometimes"
                                    "I get irritated more easily than usual"
                                    "I struggle to concentrate or stay focused"
                                    "None of the above"

  → Dynamic follow-up (if any stress symptom selected):
  q_mental_exhaustion     string    "Rarely" / "Sometimes" / "Often"
  q_stress_contributors   array     Any of: "Work pressure" / "Sleep issues" / "Personal life" /
                                            "Continuous worry" / "Physical fatigue"

GUT HEALTH (Screen 8)
────────────────────────────────
q_bloating              string      "Never" / "Sometimes" / "Often"
q_acidity               string      "Never" / "Sometimes" / "Often"
q_bowel_regularity      string      "Very regular" / "Sometimes irregular" / "Frequently irregular"
q_antibiotics_6mo       string      "Yes" / "No"
                                    ← CONFIRMED v2.1: −10 pts direct deduction to GSI if Yes

SKIN & HAIR (Screen 9) — multi-select, store as arrays
────────────────────────────────
q_hair_symptoms         array       Any of:
                                    "I have noticeable hair fall"
                                    "My hair feels thin or lacks volume"
                                    "My hair grows very slowly"
                                    "My hair feels dry or rough"
                                    "My scalp feels itchy or flaky"
                                    "My hair gets oily very quickly"
                                    "None of these"
q_hair_concern_severity string      "Mild" / "Moderate" / "Severe"  (shown if any hair concern selected)
                                    ← NEW v2.1: governs Aesthetic SKU priority level
q_skin_symptoms         array       Any of:
                                    "I get acne or frequent breakouts"
                                    "My skin feels dry or dull"
                                    "My skin gets oily or shiny often"
                                    "I have uneven skin tone or dark spots"
                                    "I get redness or irritation easily"
                                    "My skin looks tired or lacks glow"
                                    "None of these"
q_skin_concern_severity string      "Mild" / "Moderate" / "Severe"  (shown if any skin concern selected)
                                    ← NEW v2.1: governs Aesthetic SKU priority level

IMMUNITY & INFLAMMATION (Screen 10)
────────────────────────────────
q_sick_frequency        string      "Rarely" / "1-2 times a year" / "3-4 times a year" / "Very often"
q_seasonal_allergies    string      "Yes" / "No" / "Not sure"
q_joint_pain            string      "Never" / "Occasionally (a few times a month)" / "Weekly" / "Daily or almost daily"
                                    ← CONFIRMED v2.1: feeds ILI. Never / Occ +2 / Weekly +3 / Daily +4

HORMONAL HEALTH (Screen 11) — Gender-specific
────────────────────────────────
IF FEMALE:
q_periods_regular       string      "Yes — mostly regular (25-32 day cycle)" / "No — irregular or skipped" / "Not applicable"
q_periods_heavy_painful string      "Yes" / "No"
q_pms_severity          string      "Mild or none" / "Moderate" / "Severe"
q_pcos_diagnosed        string      "Yes" / "No" / "Not sure"

  → Dynamic follow-up (if irregular / severe PMS / PCOS selected):
  female_cycleLength          string  "<24 days" / "25-32 days" / "33+ days" / "Not sure"
  female_pmsSymptoms          array   Any of: "Mood swings" / "Cramps" / "Acne around cycle" /
                                              "Bloating" / "Low energy"

IF MALE:
q_male_hormonal         array       Any of:
                                    "Lower morning energy than before"
                                    "Reduced stamina during the day or workouts"
                                    "Slower strength or muscle recovery"
                                    "Decreased confidence in sexual performance"
                                    "None of these"

  → Dynamic follow-up (if any male hormonal symptom selected):
  male_hormonal_duration      string  "Less than 3 months" / "3-6 months" / "More than 6 months" / "Not sure"
  male_morningErections       string  "Yes" / "Sometimes" / "Rarely"
  male_sexualDrive            string  "Low" / "Moderate" / "Normal"

── UNIFIED LIFESTYLE & HEALTH SCREENS (Screens 12–17) ──────────────────────
Note: These screens were previously split as "secondary" post-payment screens (25A–25D).
In the v2.0 unified flow they are collected in the same session as all other screens.

SCREEN 12 — DIET & NUTRITION
────────────────────────────────
dietType                string      "Vegetarian" / "Eggetarian" / "Non-Vegetarian" / "Vegan"
                                    (may differ from Screen 3 entry — Screen 12 is the confirmed value)
fruitsVegsFrequency     string      "Rarely" / "1-2 servings/day" / "3-4 servings/day" / "More than 4 servings/day"
waterLitresPerDay       string      "Less than 1 litre" / "1-2 litres" / "More than 2 litres"
                                    ← FIXED v2.1: replaces old feelDehydrated question
alcoholFrequency        string      "Never" / "Rarely (a few times a month)" / "1-2 times a week" /
                                    "3-4 times a week" / "Daily or 5+ times a week"
                                    ← FIXED v2.1: precise bands mapping to QSM MLI and ILI scores
fishFrequency           string      "Never or rarely (less than once a month)" / "Once or twice a month" /
                                    "1-2 times a week" / "3 or more times a week"
                                    ← NEW v2.1: shown only if dietType = Non-Vegetarian. Omega-3 proxy.
                                    Vegetarian/Vegan = "N/A"

  → Dynamic follow-ups (triggered if hair concerns selected in Screen 9):
  hair_howLong          string      "Less than 3 months" / "3-6 months" / "More than 6 months"
  hair_stressLinked     string      "Yes" / "Sometimes" / "No" / "Not sure"

  → Dynamic follow-ups (triggered if skin concerns selected in Screen 9):
  skin_breakoutTiming   string      "During stress" / "Around menstrual cycle" / "After oily/junk food" / "Randomly" / "Rarely"
  skin_oilinessLevel    string      "Very oily" / "Moderately oily" / "Combination" / "Mostly dry"

SCREEN 13 — ACTIVITY & EXERCISE
────────────────────────────────
dailyActivityLevel      string      "Sedentary" / "Lightly active" / "Moderately active" / "Very active"
exerciseType            string      "Yes, strength training" / "Yes, cardio" / "Yes, both" / "No"
exerciseDaysPerWeek     string      "0" / "1-2" / "3-4" / "5+"

SCREEN 14 — DAILY HABITS & ENVIRONMENT
────────────────────────────────
hoursSittingDaily       string      "<4 hours" / "4-6 hours" / "6-8 hours" / "More than 8 hours"
smokingStatus           string      "No — I don't smoke" / "Occasionally (a few times a month)" /
                                    "Weekly (a few times a week)" / "Daily or almost daily"
                                    ← FIXED v2.1: precise bands mapping to QSM ILI scores
appetite                string      "Low" / "Normal" / "High"
sunExposure             string      "Less than 15 minutes" / "15-30 minutes" / "30-60 minutes" / "More than 1 hour"
                                    ← NEW v2.1: Vitamin D proxy when no labs available

  → Dynamic follow-ups (triggered if gut symptoms in Screen 8):
  gut_bloatingMostWhen  string      "After heavy meals" / "After most meals" / "Random" / "Rarely"
  gut_bowelPattern      string      "Mostly constipated" / "Mostly loose" / "Alternating" / "Regular"

  → Dynamic follow-ups (triggered if sleep issues in Screen 6):
  sleep_mainDisruptor   string      "Overthinking" / "Irregular routine" / "Screen time" / "Late meals" / "Not sure"

SCREEN 15 — MEDICAL CONDITIONS
────────────────────────────────
diagnosedConditions     array       Any of:
                                    "Thyroid (Hypo / Hyper)"
                                    "Diabetes / Prediabetes"
                                    "PCOS" (Female only)
                                    "Sexual performance concerns" (Male only)
                                    "Hypertension (High BP)"
                                    "High Cholesterol"
                                    "Fatty Liver / NAFLD"              ← NEW v2.1: triggers Liver Support Mode
                                    "Chronic Kidney Disease (CKD)"    ← NEW v2.1: triggers Escalation Mode + Renal Gate
                                    "Vitamin D Deficiency (diagnosed)"
                                    "Iron Deficiency / Anemia"
                                    "Anxiety Disorder / Panic Episodes"
                                    "None of the above"
                                    "Others: [text]"
conditionDuration       string      "Less than 6 months" / "6-12 months" / "1-3 years" / "More than 3 years" / "Not sure"
                                    (null if diagnosedConditions = ["None of the above"])
medicationForCondition  string      "Yes: [medicine name + dosage]" / "No"

SCREEN 16 — MEDICATIONS & SAFETY
────────────────────────────────
takingAnticoagulants    string      "Yes — I take a blood-thinning medication" / "No"
                                    ← NEW v2.1: standalone unconditional question. Clinical RB §11 trigger.
                                    Yes → anticoagulantFlag = ACTIVE → doctor override for Omega-3, K2, Curcumin
currentlyTakingSupplements string  "Yes, regularly" / "Yes, occasionally" / "No"
currentSupplements      array       Any of: "Multivitamin" / "Omega-3 / Fish Oil" / "Vitamin D" /
                                    "Magnesium" / "B-Complex" / "Biotin / Hair supplements" /
                                    "Probiotics" / "Protein Powder" / "Collagen" / "Creatine" /
                                    "Ashwagandha or other herbal supplements" / "Iron" / "Calcium" /
                                    "Other: [text]"
                                    (empty array [] if not taking supplements)
knownAllergies          string      "Yes: [text]" / "No"

SCREEN 17 — SUPPLEMENT PREFERENCES
────────────────────────────────
tabletTolerance         string      "I'm fine with whatever — more is fine if it works" /
                                    "I prefer 4-6 tablets — manageable" /
                                    "I want minimal — 1 to 3 tablets max"
                                    ← NEW v2.1: CLS Factor 4. Maps: 7+ = +15, 4-6 = +10, 1-3 = +5
preferredTiming         string      "Morning" / "Evening" / "Split — morning and evening" / "No preference"
                                    ← NEW v2.1: informs sachet timing labels
swallowingDifficulty    string      "No — no problem" / "Sometimes" / "Yes — I prefer powder or liquid forms"
                                    ← NEW v2.1: format flag for nutritionist review
```

---

## Part B — Blood Markers (Raw Thyrocare Output)

These are the exact values as reported by Thyrocare. No interpretation.
Units must match Thyrocare's standard output exactly.
All 30 CBC sub-fields, all lipid ratios, all liver sub-fields — capture everything.

```
_labVendor              string      "Thyrocare"
_collectionMethod       string      "Thyrocare Home Collection" / "Lab Walk-in"
_collectionDate         string      e.g. "March 4, 2026"
_reportDate             string      e.g. "March 5, 2026"
_unitNormalizationApplied  bool     false (raw values only — pipeline normalizes)

── WELLNESS PANEL [5 markers] ──────────────────────────────────────────────
hba1c                   string      e.g. "5.9%"
hscrp                   string      e.g. "3.2 mg/L"
testosterone            string      e.g. "520 ng/dL" (Male) / "38 ng/dL" (Female)
vitaminB12              string      e.g. "210 pg/mL"
vitaminD_25OH           string      e.g. "18 ng/mL"

── COMPLETE HEMOGRAM [30 markers] ──────────────────────────────────────────
hemoglobin              string      e.g. "14.2 g/dL"
totalWBC                string      e.g. "7200 cells/mcL"
plateletCount           string      e.g. "220 x 10^3/mcL"
hematocrit_PCV          string      e.g. "42%"
mcv                     string      e.g. "88 fL"
mch                     string      e.g. "29 pg"
mchc                    string      e.g. "33 g/dL"
rdwCV                   string      e.g. "13.2%"
rdwSD                   string      e.g. "41.8 fL"
rdwI                    string      e.g. "16.1"
neutrophils_pct         string      e.g. "62%"
neutrophils_abs         string      e.g. "4464 cells/mcL"
lymphocytes_pct         string      e.g. "28%"
lymphocytes_abs         string      e.g. "2016 cells/mcL"
monocytes_pct           string      e.g. "6%"
monocytes_abs           string      e.g. "432 cells/mcL"
eosinophils_pct         string      e.g. "3%"
eosinophils_abs         string      e.g. "216 cells/mcL"
basophils_pct           string      e.g. "1%"
basophils_abs           string      e.g. "72 cells/mcL"
immatureGranulocytes_pct   string  e.g. "0.2%"
immatureGranulocytes_abs   string  e.g. "14 cells/mcL"
nucleatedRBC            string      e.g. "0 /100 WBC"
nucleatedRBC_pct        string      e.g. "0%"
mpv                     string      e.g. "9.4 fL"
plateletcrit_PCT        string      e.g. "0.21%"
pdw                     string      e.g. "11.2 fL"
plateletLargeCellRatio_PLCR  string  e.g. "19.4%"
totalRBC                string      e.g. "4.9 x 10^6/mcL"
mentzerIndex            string      e.g. "18.0"

── IRON DEFICIENCY [4 markers] ─────────────────────────────────────────────
serumIron               string      e.g. "85 ug/dL"
tibc                    string      e.g. "320 ug/dL"
uibc                    string      e.g. "235 ug/dL"
transferrinSaturation   string      e.g. "27%"
ferritin                string      e.g. "68 ng/mL"  (null if not available — log in metadata)

── RENAL [7 markers] ───────────────────────────────────────────────────────
creatinine_serum        string      e.g. "0.9 mg/dL"
bun                     string      e.g. "14 mg/dL"
bunCreatinineRatio      string      e.g. "15.6"
urea_calculated         string      e.g. "29.9 mg/dL"
ureaCreatinineRatio     string      e.g. "33.2"
uricAcid                string      e.g. "5.2 mg/dL"
calcium                 string      e.g. "9.4 mg/dL"
egfr                    string      e.g. "92 mL/min/1.73m2"  (computed from creatinine + age)

── LIPID PANEL [10 markers] ────────────────────────────────────────────────
totalCholesterol        string      e.g. "198 mg/dL"
hdl_direct              string      e.g. "48 mg/dL"
ldl_direct              string      e.g. "122 mg/dL"
vldl                    string      e.g. "28 mg/dL"
nonHDL_cholesterol      string      e.g. "150 mg/dL"
triglycerides           string      e.g. "165 mg/dL"
tcHdlRatio              string      e.g. "4.1"
hdlLdlRatio             string      e.g. "0.39"
ldlHdlRatio             string      e.g. "2.5"
trigHdlRatio            string      e.g. "3.4"

── LIVER PANEL [12 markers] ────────────────────────────────────────────────
alt_sgpt                string      e.g. "28 U/L"
ast_sgot                string      e.g. "24 U/L"
sgotSgptRatio           string      e.g. "0.86"
ggt                     string      e.g. "22 U/L"
alkalinePhosphatase     string      e.g. "72 U/L"
bilirubinTotal          string      e.g. "0.8 mg/dL"
bilirubinDirect         string      e.g. "0.2 mg/dL"
bilirubinIndirect       string      e.g. "0.6 mg/dL"
albumin_serum           string      e.g. "4.2 g/dL"
totalProtein            string      e.g. "7.1 g/dL"
serumGlobulin           string      e.g. "2.9 g/dL"
albuminGlobulinRatio    string      e.g. "1.45"

── THYROID ──────────────────────────────────────────────────────────────────
tsh                     string      e.g. "2.4 mIU/L"

── GLUCOSE ──────────────────────────────────────────────────────────────────
fastingGlucose          string      e.g. "108 mg/dL"

── ADDITIONAL (null if not ordered) ────────────────────────────────────────
folate                  string      e.g. "8.2 ng/mL"    — null if not ordered
homocysteine            string      e.g. "12.1 umol/L"  — null if not ordered
cortisol                string      e.g. "18.4 ug/dL"   — null if not ordered
```

---

## File Naming Convention

```
raw_UV-2026-00XX_FirstnameLastname.json
```

Example: `raw_UV-2026-0002_PriyaSharma.json`

---

## How Claude Converts Raw → Patient JSON

When asked to convert `raw_UV-XXXX_Name.json` → `patient_UV-XXXX_Name.json`:

### Step 1 — Score the questionnaire (QSM v2.1)
Read `UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.docx`. Apply all scoring rules to Part A answers.
Compute: ESI, SSI, TSI, GSI, MLI, ILI, HRI — all with bands.
Note: ESI maximum is now 18 (expanded from 14 in QSM v2.0). Caffeine and screen-before-bed are universal SSI inputs.

### Step 2 — Interpret blood markers (Lab RB v1.0)
Read `UVERAA_LAB_INTERPRETATION___NORMALIZATION_RULEBOOK.docx`.
For each marker in Part B, determine: status (Deficient / Low-Normal / Borderline / Normal / Elevated)
and whether it triggers any supplement stack rules.

### Step 3 — Calculate Body Score (BSE v1.1)
Read `UVERAA_-_BODY_SCORE_ENGINE.docx`.
Compute 6 domain scores + composite body score + raw scores + suppressor adjustments.
Note: BSE v1.1 uses updated ESI max of 18, caffeine question source (Screen 6 Q5), fish frequency and sun exposure modifiers in Nutrient Resilience.

### Step 4 — Determine modes
Apply mode logic from Clinical Rulebook v1.2:
- Metabolic Mode (HbA1c ≥6.0%)
- Liver Support Mode L1 (ALT 45–60 U/L or GGT ≥60 U/L or Fatty Liver self-report)
- Liver Support Mode L2 (ALT ≥60 U/L)
- PCOS Mode (Female + diagnosed)
- Fertility Mode (HRI threshold + metabolic co-factor)
- Escalation Mode (severe biomarker breaches or CKD self-report)
- Anticoagulant Mode (takingAnticoagulants = Yes)
- Renal Gate (eGFR <60 from labs or CKD self-report)

### Step 5 — Assign supplement stack
Read `UVERAA_CLINICAL_RULEBOOK_V1_2.docx`.
Map triggers → SKUs. Confirm every skuCode exists in `Uveraa_SKU_Master_List.xlsx`.

### Step 6 — Run all safety checks
Pregnancy flag, renal gate (eGFR), liver gate (ALT), anticoagulant flag, tablet count, duration locks, interactions.
MVM cumulative overlap: check Iron, Zinc, Folate totals across all assigned SKUs including MVM background doses.
Biotin check: if UV-BIOTIN-5000MCG assigned, log pre-lab pause advisory in IPD Section 06.

### Step 7 — Output `patient_UV-XXXX_Name.json`
Use Rahul Mehta JSON as schema reference. No pricing fields. Clinical only.

---

## Dummy Profile Generation Rules

When generating dummy profiles for testing:

1. **Make them clinically realistic** — not perfect health, not extreme illness.
   Aim for Band 3–4 on at least 2–3 indices. This is the typical Uveraa customer.

2. **Vary the archetypes** — use these as templates:
   - **Urban stressed male** (34–42): High TSI, moderate ESI, borderline metabolic
   - **Young professional female** (26–34): PCOS signals, iron-borderline, moderate sleep
   - **Active female with fatigue** (28–38): Low D3, B12, high ESI, good metabolic
   - **Middle-aged male with metabolic risk** (40–50): High MLI, borderline HbA1c, high TG
   - **Young female with gut + hormonal issues** (22–30): High GSI, PCOS, low ferritin

3. **Blood markers must be internally consistent**
   - Low B12 → check hemoglobin / MCV makes sense
   - High TG → HDL should be lower, VLDL higher
   - Borderline HbA1c → fasting glucose should also be borderline
   - Low D3 → check if calcium is within range

4. **Questionnaire answers must match the blood markers**
   - If TSI Band 4 → stress symptoms array must be populated (3+ selections)
   - If ESI Band 4 → energy "Very low" or "Low" + midday crashes "Often"
   - If GSI Band 3 → bloating "Sometimes/Often" + irregular motions
   - If brain fog "Often" → ESI will be higher; check B12 is low-normal or lower

5. **Use realistic Indian demographics**
   - Cities: Delhi, Mumbai, Bengaluru, Hyderabad, Pune, Chennai, Kolkata, Indore
   - Occupations: IT professional, business owner, teacher, homemaker, doctor, finance

6. **Never use a real person's data for dummies** — all values are fictional.

---

## PDF Layout — LOCKED v4.0 · March 2026

When asked to generate a PDF for any raw input profile, use `generate_raw_pdf.py`.
The layout below is **locked** — do not change structure, section order, or pairing without founder approval.

### Generator
```
python generate_raw_pdf.py --input raw_UV-XXXX_Name.json
# Auto-names output: RAW_UV-XXXX_NAME.pdf
```

### Document Structure (locked)

```
TOPBAR
  Left:  UVERAA  ·  RAW INPUT PROFILE  ·  INTERNAL · NEVER DISTRIBUTE
  Right: UID · Patient Name · Generated date · Schema v3.0
  Background: #111111

PATIENT STRIP
  7 cells: Patient | User ID | Age/Sex | BMI/Waist | City/Diet | Primary Goal | Lab Date
  Background: FOREST_L (#E8F2EE) · 2pt FOREST bottom border · cell separators

─── PART A — QUESTIONNAIRE RESPONSES ───────────────────────────── [divider]

  A1   User Profile & Demographics          [full width · 5 cols]
       name · age · gender · city · dietType · height · weight · waist · occupation · pregnant

  A2   Goals                 │  A3  Energy & Sleep      [35% / 65%]
       primaryGoal (hi)           energyLevel · middayCrash · wakeRefreshed · brainFog
       secondaryGoal              sleepHours · sleepQuality · troubleFalling · wakeDuringNight
                                  caffeinePerDay · screenBeforeBed

  A4   Stress Symptoms                      [full width · 1 col]
       stressSymptoms (multi-select array) · mentalExhaustion · stressContributors

  A5   Gut Health            │  A6  Immunity & Inflammation  [50% / 50%]
       bloating · acidity          sickFrequency · seasonalAllergies · jointPain
       bowelRegularity · antibiotics

  A7   Skin & Hair           │  A8  Hormonal (M/F)       [50% / 50%]
       hairSymptoms · hairSeverity        Female: periodsRegular · periodsHeavyPainful
       skinSymptoms · skinSeverity               pmsSeverity · pcosDiagnosed
                                          Male:   maleHormonalSymptoms

─── UNIFIED LIFESTYLE SCREENS (12–17) ──────────────────────────── [divider]

  A9   Diet & Nutrition (Screen 12) │  A10 Activity & Exercise (Screen 13)  [50% / 50%]
       dietType · fruits/veg · water          activityLevel · exerciseType · daysPerWeek
       alcohol · fishFrequency
       + hairFollowUp if _triggered
       + skinFollowUp if _triggered

  A11  Daily Habits (Screen 14)             [full width · 5 cols]
       hoursSitting · smoking · appetite · sunExposure
       + gutFollowUp if _triggered  + sleepFollowUp if _triggered

  A12  Medical & Safety (Screens 15–16)     [full width · 4 cols]
       diagnosedConditions · conditionDuration · medication
       takingAnticoagulants · currentSupplements · knownAllergies
       + femaleHormonalFollowUp fields if _triggered (Female only)

  A13  Supplement Preferences (Screen 17)   [full width · 3 cols]
       tabletTolerance · preferredTiming · swallowingDifficulty

─── PART B — BLOOD MARKERS · Raw Thyrocare Output · No Normalisation ── [divider]

  B1   ★ Wellness Panel                     [full width · featured table]
       5-row table: Marker | Value (coloured by flag) | Unit | Uveraa Threshold | Status chip
       Markers: Vitamin D3 · Vitamin B12 · hs-CRP · HbA1c · Testosterone
       Badge: AMBER — collection method · date · Lab RB v1.0

  B2   Additional Markers    │  B3  Iron Deficiency Panel [30% / 70%]
       folate · homocysteine       serumIron · TIBC · UIBC
       cortisol                    transferrinSaturation · ferritin

  B4   Lipid Panel (10)      │  B5  Liver Panel (12)      [50% / 50%]
       totalCholesterol · HDL       ALT · AST · SGOT:SGPT
       LDL · VLDL · nonHDL         GGT · alkPhos · bilirubins
       triglycerides · ratios       albumin · protein · globulin · A:G

  B6   Renal Panel (8)       │  B7  Thyroid & Glucose     [60% / 40%]
       creatinine · BUN · ratios    TSH · fastingGlucose
       urea · uricAcid · calcium · eGFR

  B8   Complete Hemogram (30 markers)       [full width · 6 cols]
       Full CBC dump — supporting data only. Not featured.

FOOTER
  Left:  UVERAA · Raw Input Profile · UID · Patient Name
  Right: Generated timestamp · Schema v3.0 · CONFIDENTIAL
```

### Colour Rules (locked)
| Marker Status  | Flag chip  | KV text colour |
|---|---|---|
| Deficient / Red zone | RED chip · #C0392B | RED |
| Low-Normal / Amber zone | AMBER chip · #B7680A | AMBER |
| Normal / Green zone | GREEN chip · #1E7A3E | GREEN |
| Review / Unknown | GREY chip | Default |

### What Does NOT Belong in This File
- ❌ ESI (External Supplement Intelligence) — belongs in IPD only
- ❌ Supplement stack recommendations — belongs in patient JSON + IPD
- ❌ Body scores or clinical risk flags — derived downstream, not raw
- ❌ Pricing — belongs in IPD only
- ❌ Doctor review fields — belongs in Doctor Report only

### Section Header Style (locked)
All section headers (A1–A13, B1–B8) use the IPD `.sec-hd` pattern:
- Dark `#111111` background
- Section code (left, mono, grey)
- Section title (centre-left, white, bold)
- Optional badge (right, tinted background)
- Vertical divider between code and title

---

## Versioning

| Version | Date | Change |
|---|---|---|
| v1.0 | March 2026 | Initial skill — zero-stage raw input format |
| v2.0 | March 2026 | Full schema update: added all Section 4 screens (25A–25D), all dynamic follow-up questions, full 30-field CBC, all lipid/liver/renal sub-ratios |
| v2.1 | March 2026 | PDF layout locked — `generate_raw_pdf.py v4.0`. ESI removed from raw file scope (belongs in IPD). Document structure A1–A12 + B1–B8 frozen. |
| v3.0 | March 2026 | **Unified flow**: removed payment wall split. Old Screens 25A–25D replaced with Screens 12–17. 17 new Part A fields added (brainFog, caffeinePerDay, screenBeforeBed, q_hair_concern_severity, q_skin_concern_severity, q_joint_pain corrected options, waterLitresPerDay, alcoholFrequency corrected bands, fishFrequency, smokingStatus corrected bands, sunExposure, takingAnticoagulants, diagnosedConditions expanded, tabletTolerance, preferredTiming, swallowingDifficulty). QSM v2.0 → v2.1, BSE v1.0 → v1.1, Clinical RB v1.1 → v1.2. PDF layout updated A1–A13 + B1–B8. |

---

*Uveraa Raw Input Profile Skill · v3.0 · March 2026*
*Zero-stage file: Questionnaire answers + Blood markers → feeds full pipeline*
*For dummy testing and real patient intake. Never distribute blood data externally.*
