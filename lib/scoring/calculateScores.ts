/**
 * UVERAA Scoring Engine — v2.1
 * Deterministic severity index computation per UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.
 *
 * Indices calculated:
 *   ESI  — Energy Severity Index       (0–18)
 *   SSI  — Sleep Severity Index         (0–18)
 *   TSI  — Total Stress Index           (0–14)
 *   GSI  — Gut Severity Index           (unbounded negative possible due to antibiotics −10)
 *   MLI  — Metabolic Lifestyle Index    (0–24)
 *   ILI  — Inflammation Lifestyle Index (0–9)
 *   HRI  — Hormonal Risk Index
 *   CLS  — Compliance Likelihood Score
 *
 * Domain scores (0–100 scale) are derived from severity indices for the Body Score Engine.
 */

import { BodyScores, SeverityIndices } from '../types/quiz';
import { waistCmFromAnswer } from '@/lib/quiz/measurements';

interface QuizResponses {
    [key: string]: any;
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

const NONE_VALUES = ['None of the above', 'None of these'];

function countSelectedSymptoms(arr: any): number {
    if (!Array.isArray(arr)) return 0;
    return arr.filter((s: string) => !NONE_VALUES.includes(s)).length;
}

// ─── 3.1  ESI — Energy Severity Index ───────────────────────────────────────

export function calculateESI(r: QuizResponses): number {
    let esi = 0;

    // Q1 energyLevel (Very Low removed from UI; Low remains high severity)
    const el = r.energyLevel;
    if (el === 'Very Low') esi += 4; // legacy answers
    else if (el === 'Low') esi += 3;
    else if (el === 'Average') esi += 1;

    // Q2 middayCrash
    const mc = r.middayCrash;
    if (mc === 'Sometimes') esi += 2;
    else if (mc === 'Often') esi += 3;

    // Q3 wakeRefreshed
    const wr = r.wakeRefreshed;
    if (wr === 'Sometimes') esi += 2;
    else if (wr === 'Never') esi += 4;

    // Q4 brainFog (new)
    const bf = r.brainFog;
    if (bf === 'Sometimes') esi += 2;
    else if (bf === 'Often — it affects my day') esi += 4;

    // Secondary: appetite = Low (Screen 14)
    if (r.appetite === 'Low') esi += 1;

    // Secondary: water < 1L (Screen 12)
    if (r.waterLitresPerDay === 'Less than 1 litre') esi += 2;

    // Secondary: sitting > 8h (Screen 14)
    if (r.hoursSittingDaily === 'More than 8 hours') esi += 1;

    return esi;
}

// ─── 3.2  SSI — Sleep Severity Index ────────────────────────────────────────

export function calculateSSI(r: QuizResponses): number {
    let ssi = 0;

    // Q1 sleepHours ('5 to 7 hours' replaces old 5–6 / 6–7 mid band)
    const sh = r.sleepHours;
    if (sh === 'Less than 5 hours') ssi += 3;
    else if (sh === '5 to 7 hours') ssi += 2;
    else if (sh === '5–6 hours') ssi += 2; // legacy
    else if (sh === '6–7 hours') ssi += 1; // legacy

    // Q2 sleepQuality
    const sq = r.sleepQuality;
    if (sq === 'Okay') ssi += 2;
    else if (sq === 'Poor') ssi += 4;

    // Q3 troubleFallingAsleep
    const tf = r.troubleFallingAsleep;
    if (tf === 'Sometimes') ssi += 2;
    else if (tf === 'Yes') ssi += 4;

    // Q4 nightAwakenings
    const na = r.nightAwakenings;
    if (na === 'Sometimes') ssi += 2;
    else if (na === 'Often') ssi += 4;

    // Q5 caffeinePerDay — >5 cups = SSI +1 (4–5 cups option removed)
    const cp = r.caffeinePerDay;
    if (cp === 'More than 5 cups') ssi += 1;
    else if (cp === '4–5 cups') ssi += 1; // legacy

    // Q6 screenBeforeBed (moved to universal) — Yes = SSI +1
    if (r.screenBeforeBed === 'Yes — almost every night') ssi += 1;

    return ssi;
}

// ─── 3.3  TSI — Total Stress Index ──────────────────────────────────────────

export function calculateTSI(r: QuizResponses): number {
    let tsi = 0;

    // Q1 stressSymptoms: each selected = TSI +1
    tsi += countSelectedSymptoms(r.stressSymptoms);

    // Q2 mentalExhaustion
    const me = r.mentalExhaustion;
    if (me === 'Sometimes') tsi += 2;
    else if (me === 'Often') tsi += 4;

    // smokingStatus also feeds TSI per scoring map
    const ss = r.smokingStatus;
    if (ss === 'Occasionally (a few times a month)') tsi += 2;
    else if (ss === 'Weekly (a few times a week)') tsi += 3;
    else if (ss === 'Daily or almost daily') tsi += 4;

    return tsi;
}

// ─── 3.4  GSI — Gut Severity Index ──────────────────────────────────────────

export function calculateGSI(r: QuizResponses): number {
    let gsi = 0;

    // bloating
    if (r.bloating === 'Sometimes') gsi += 2;
    else if (r.bloating === 'Often') gsi += 4;

    // acidity
    if (r.acidity === 'Sometimes') gsi += 2;
    else if (r.acidity === 'Often') gsi += 4;

    // bowelPatterns (always asked; bowelRegularity removed)
    const bp = r.bowelPatterns;
    if (bp === 'Mostly constipated' || bp === 'Mostly loose') gsi += 2;
    else if (bp === 'Alternating') gsi += 4;
    // legacy bowelRegularity
    else if (r.bowelRegularity === 'Sometimes irregular') gsi += 2;
    else if (r.bowelRegularity === 'Frequently irregular') gsi += 4;

    // antibioticsLast6Months — Yes = GSI −10 (penalise gut)
    if (r.antibioticsLast6Months === 'Yes') gsi += 10; // higher = worse

    // fruitsVegsFrequency (fiber modifier)
    const fv = r.fruitsVegsFrequency;
    if (fv === 'Rarely') gsi += 3;
    else if (fv === '1–2 servings a day') gsi += 2;
    else if (fv === '3–4 servings a day') gsi += 1;

    // waterLitresPerDay < 1L
    if (r.waterLitresPerDay === 'Less than 1 litre') gsi += 2;

    return gsi;
}

// ─── 3.5  MLI — Metabolic Lifestyle Index ───────────────────────────────────

export function calculateMLI(r: QuizResponses): number {
    let mli = 0;

    // exerciseDaysPerWeek (dominant input)
    const ed = r.exerciseDaysPerWeek;
    if (ed === '0 days') mli += 1;
    else if (ed === '1–2 days') mli += 6;
    else if (ed === '3–4 days') mli += 10;
    else if (ed === '5 or more days') mli += 15;

    // waist above Asian threshold (computed from waist_cm)
    const waist = waistCmFromAnswer(r.waist_cm);
    const gender = r.gender;
    if (waist) {
        const threshold = gender === 'Female' ? 80 : 90;
        if (waist > threshold) mli += 2;
    }

    // hoursSittingDaily > 8h
    if (r.hoursSittingDaily === 'More than 8 hours') mli += 2;

    // appetite = High
    if (r.appetite === 'High') mli += 1;

    // alcoholFrequency
    const af = r.alcoholFrequency;
    if (af === '3–4 times a week') mli += 2;
    else if (af === 'Daily or 5+ times a week') mli += 4;

    return mli;
}

// ─── 3.6  ILI — Inflammation Lifestyle Index ───────────────────────────────

export function calculateILI(r: QuizResponses): number {
    let ili = 0;

    // jointPainFrequency
    const jp = r.jointPainFrequency;
    if (jp === 'Occasionally (a few times a month)') ili += 2;
    else if (jp === 'Weekly') ili += 3;
    else if (jp === 'Daily or almost daily') ili += 4;

    // obesity: BMI > 27 (computed from height/weight)
    const weight = Number(r.weight);
    const heightObj = r.height;
    if (weight && heightObj) {
        const heightCm = heightObj.heightInCm || heightObj.value;
        if (heightCm) {
            const heightM = Number(heightCm) / 100;
            const bmi = weight / (heightM * heightM);
            if (bmi > 27) ili += 2;
        }
    }

    // poorSleep: SSI ≥ 10 (calculated separately, added in calculateAllIndices)
    // — handled in calculateAllIndices

    // smokingStatus
    const ss = r.smokingStatus;
    if (ss === 'Occasionally (a few times a month)') ili += 2;
    else if (ss === 'Weekly (a few times a week)') ili += 3;
    else if (ss === 'Daily or almost daily') ili += 4;

    // alcoholFrequency — for ILI (different bands than MLI to avoid double counting)
    const af = r.alcoholFrequency;
    if (af === 'Rarely (a few times a month)') ili += 2;
    else if (af === '1–2 times a week') ili += 3;
    else if (af === '3–4 times a week') ili += 3;
    // Daily/5+ counted in MLI not ILI per scoring map

    return ili;
}

// ─── 3.8  HRI — Hormonal Risk Index ────────────────────────────────────────

export function calculateHRI(r: QuizResponses): number {
    let hri = 0;
    const gender = r.gender;

    if (gender === 'Female') {
        if (r.periodsRegular === 'No — irregular or skipped periods') hri += 3;
        if (r.periodsHeavyPainful === 'Yes') hri += 1;

        const pms = r.pmsSeverity;
        if (pms === 'Moderate') hri += 2;
        else if (pms === 'Severe') hri += 3;
    } else if (gender === 'Male') {
        // Each selected symptom = HRI +2
        const symptoms = r.maleHormonalSymptoms;
        if (Array.isArray(symptoms)) {
            const count = symptoms.filter((s: string) => !NONE_VALUES.includes(s)).length;
            hri += count * 2;
        }
    }

    return hri;
}

// ─── 3.9  CLS — Compliance Likelihood Score ────────────────────────────────

export function calculateCLS(r: QuizResponses, ssi: number, tsi: number): number {
    let cls = 20; // Base score

    // Factor 1 — Sleep Quality (from SSI bands)
    if (ssi <= 3) cls += 20;       // Band 1
    else if (ssi <= 6) cls += 20;  // Band 2
    else if (ssi <= 9) cls += 15;  // Band 3
    else if (ssi <= 13) cls += 10; // Band 4
    else cls += 5;                 // Band 5

    // Factor 2 — Stress Level (from TSI)
    if (tsi <= 2) cls += 15;
    else if (tsi <= 5) cls += 10;
    else if (tsi <= 8) cls += 5;
    // 9+ = +0

    // Factor 3 — Goal Clarity
    const goals = r.goals;
    if (goals && typeof goals === 'object') {
        const primaryCount = Array.isArray(goals.primary_goals) ? goals.primary_goals.length : 0;
        const secondaryCount = Array.isArray(goals.secondary_goals) ? goals.secondary_goals.length : 0;
        if (primaryCount === 1 && secondaryCount === 0) cls += 10; // single goal
        else cls += 5; // multiple goals
    } else {
        cls += 5;
    }

    // Factor 4 — Tablet Tolerance (new, now sourced from Screen 17)
    const tt = r.tabletTolerance;
    if (tt === "I'm fine with whatever — more is fine if it works") cls += 15;
    else if (tt === 'I prefer 4–6 tablets — manageable') cls += 10;
    else if (tt === 'I want minimal — 1 to 3 tablets max') cls += 5;

    // Factor 5 — Age
    const age = Number(r.age);
    if (age >= 25 && age <= 55) cls += 10;
    else if (age > 0) cls += 5;

    // Factor 6 — Supplement History
    const sh = r.takingSupplements;
    if (sh === 'Yes, regularly') cls += 10;
    else if (sh === 'Yes, occasionally') cls += 5;
    // No = +0

    return cls;
}

// ─── All Indices ────────────────────────────────────────────────────────────

export function calculateAllIndices(r: QuizResponses): SeverityIndices {
    const ESI = calculateESI(r);
    const SSI = calculateSSI(r);
    const TSI = calculateTSI(r);
    const GSI = calculateGSI(r);
    const MLI = calculateMLI(r);
    let ILI = calculateILI(r);
    const HRI = calculateHRI(r);

    // ILI secondary: poorSleep (SSI ≥ 10) → ILI +1
    if (SSI >= 10) ILI += 1;

    const CLS = calculateCLS(r, SSI, TSI);

    return { ESI, SSI, TSI, GSI, MLI, ILI, HRI, CLS };
}

// ─── DOMAIN SCORES (0–100) ─────────────────────────────────────────────────
// Convert severity indices to 0–100 scores for Body Score Engine.
// Higher score = better health. Clamped to [0, 100].

function clamp(v: number): number {
    return Math.max(0, Math.min(100, Math.round(v)));
}

export function calculateEnergyScore(r: QuizResponses): number {
    const esi = calculateESI(r);
    // ESI range 0–18. Map: 0 = 100, 18 = 0
    return clamp(100 - (esi / 18) * 100);
}

export function calculateSleepScore(r: QuizResponses): number {
    const ssi = calculateSSI(r);
    // SSI range 0–18
    return clamp(100 - (ssi / 18) * 100);
}

export function calculateStressScore(r: QuizResponses): number {
    const tsi = calculateTSI(r);
    // TSI range 0–14
    return clamp(100 - (tsi / 14) * 100);
}

export function calculateGutScore(r: QuizResponses): number {
    const gsi = calculateGSI(r);
    // GSI can go up to ~25 with antibiotics
    return clamp(100 - (gsi / 25) * 100);
}

export function calculateSkinHairScore(r: QuizResponses): number {
    let score = 100;

    const hairConcerns = r.hairConcerns;
    if (Array.isArray(hairConcerns)) {
        const count = hairConcerns.filter((c: string) => !NONE_VALUES.includes(c)).length;
        score -= count * 8;
    }

    const skinConcerns = r.skinConcerns;
    if (Array.isArray(skinConcerns)) {
        const count = skinConcerns.filter((c: string) => !NONE_VALUES.includes(c)).length;
        score -= count * 8;
    }

    // Severity modifiers
    const hairSev = r.hairConcernSeverity;
    if (hairSev?.includes('Severe')) score -= 10;
    else if (hairSev?.includes('Moderate')) score -= 5;

    const skinSev = r.skinConcernSeverity;
    if (skinSev?.includes('Severe')) score -= 10;
    else if (skinSev?.includes('Moderate')) score -= 5;

    return clamp(score);
}

export function calculateHormonalScore(r: QuizResponses): number {
    const hri = calculateHRI(r);
    // Female max HRI ~7, Male max HRI ~8 (4 symptoms × 2)
    const maxHri = r.gender === 'Female' ? 7 : 8;
    return clamp(100 - (hri / maxHri) * 100);
}

export function calculateImmunityScore(r: QuizResponses): number {
    let score = 100;

    const sf = r.sickFrequency;
    if (sf === 'Very often') score -= 35;
    else if (sf === '3–4 times a year') score -= 20;
    else if (sf === '1–2 times a year') score -= 10;

    if (r.seasonalAllergies === 'Yes') score -= 15;

    const jp = r.jointPainFrequency;
    if (jp === 'Daily or almost daily') score -= 25;
    else if (jp === 'Weekly') score -= 15;
    else if (jp === 'Occasionally (a few times a month)') score -= 10;

    return clamp(score);
}

export function calculateMetabolicScore(r: QuizResponses): number {
    const mli = calculateMLI(r);
    // MLI max 24 — but higher MLI = more active = better
    // Invert: sedentary people have low MLI and should have low score... actually MLI
    // scoring: exercise contributes most (+15), so high MLI = active = good.
    // But the scoring doc treats MLI as a composite where higher = more metabolic activity.
    // For body score: higher MLI = better metabolic health.
    return clamp((mli / 24) * 100);
}

export function calculateOverallScore(scores: Omit<BodyScores, 'overallScore'>): number {
    const {
        energyScore, sleepScore, stressScore, gutScore,
        skinHairScore, hormonalScore, immunityScore, metabolicScore,
    } = scores;

    // Weighted average per Body Score Engine domains
    const weighted =
        energyScore * 0.15 +
        sleepScore * 0.15 +
        stressScore * 0.10 +
        gutScore * 0.10 +
        skinHairScore * 0.10 +
        hormonalScore * 0.10 +
        immunityScore * 0.10 +
        metabolicScore * 0.20;

    return Math.round(weighted);
}

export function calculateAllScores(responses: QuizResponses): BodyScores {
    const energyScore = calculateEnergyScore(responses);
    const sleepScore = calculateSleepScore(responses);
    const stressScore = calculateStressScore(responses);
    const gutScore = calculateGutScore(responses);
    const skinHairScore = calculateSkinHairScore(responses);
    const hormonalScore = calculateHormonalScore(responses);
    const immunityScore = calculateImmunityScore(responses);
    const metabolicScore = calculateMetabolicScore(responses);

    const overallScore = calculateOverallScore({
        energyScore,
        sleepScore,
        stressScore,
        gutScore,
        skinHairScore,
        hormonalScore,
        immunityScore,
        metabolicScore,
    });

    return {
        energyScore,
        sleepScore,
        stressScore,
        gutScore,
        skinHairScore,
        hormonalScore,
        immunityScore,
        metabolicScore,
        overallScore,
    };
}
