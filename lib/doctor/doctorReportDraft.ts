import { formatQuestionnaireValue } from '@/lib/quiz/formatAnswer';
import { extractQuestionnaireProfile } from '@/lib/quiz/questionnaireProfile';

/** Subset of fields needed to build / merge the editable doctor report draft */
export type DoctorReportSourceData = {
    userName: string;
    userAge: number | null;
    userGender: string | null;
    bodyScore: number | null;
    domainScores: unknown;
    questionnaire: unknown;
    secondaryQuestionnaire?: unknown;
    severityIndices?: Record<string, number> | null;
    stack: unknown;
    ipdMetadata: unknown;
    labs: unknown;
    doctorNote: string | null;
    doctorReportOverrides?: unknown;
    /** Logged-in doctor profile — used to prefill sign-off when no saved draft values exist */
    doctorDefaults?: {
        name: string;
        registrationNumber?: string | null;
    };
};

function asObj(v: unknown): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
}
function asArr(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}
function sv(v: unknown, fallback = '—'): string {
    if (v == null || v === '') return fallback;
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
}
function qf(q: Record<string, unknown> | null, ...keys: string[]): string {
    if (!q) return '—';
    for (const k of keys) {
        const formatted = formatQuestionnaireValue(q[k]);
        if (formatted) return formatted;
    }
    return '—';
}

/** Persisted under clinicalEvaluation.doctorReportOverrides */
export type DoctorReportDraft = {
    patientBanner: {
        patientName: string;
        ageSex: string;
        bmiWaist: string;
        bodyScoreDisplay: string;
        planTier: string;
    };
    profileRows: Array<{ label: string; value: string }>;
    bodyScore: number | null;
    domainScores: Record<string, number>;
    /** Key: `${index}::${markerName}` */
    labClinicalNotes: Record<string, string>;
    signOff: {
        reviewedBy: string;
        registrationNo: string;
        dateOfReview: string;
        signature: string;
    };
    modRows: Array<{
        sku: string;
        action: string;
        modifiedValue: string;
        clinicalReason: string;
        initials: string;
    }>;
    customStackRows: Array<{
        sku: string;
        name: string;
        dosage: string;
        frequency: string;
        duration: string;
        trigger: string;
        rationale: string;
    }>;
    removedMandatoryRows: number[];
    removedOptionalRows: number[];
    customBoosterRows: Array<{
        sku: string;
        name: string;
        dosage: string;
        frequency: string;
        duration: string;
        trigger: string;
        rationale: string;
    }>;
    doctorNote: string;
};

export function labNoteKey(i: number, name: string): string {
    return `${i}::${name}`;
}

export function buildDoctorReportDraft(data: DoctorReportSourceData): DoctorReportDraft {
    const q = asObj(data.questionnaire);
    const stackData = asObj(data.stack);
    const mandatory = asArr(stackData?.mandatory);
    const ipdMeta = asObj(data.ipdMetadata);
    const qv = (...keys: string[]) => qf(q, ...keys);

    const profile = extractQuestionnaireProfile(q, {
        secondaryQuestionnaire: data.secondaryQuestionnaire,
        severityIndices: data.severityIndices,
    });
    const disp = (v: string | null, fallback = '—') => v ?? fallback;

    const bmiWaist = [
        profile.bmi ? `${profile.bmi} kg/m²` : null,
        profile.waist ? `${profile.waist} cm` : null,
    ].filter(Boolean).join(' · ') || '—';
    const ageGender = [data.userAge ? `${data.userAge} yrs` : qv('age'), data.userGender ? data.userGender.charAt(0).toUpperCase() + data.userGender.slice(1) : qv('gender', 'sex')].filter(v => v !== '—').join(' · ') || '—';
    const planTier = sv(ipdMeta?.tier ?? ipdMeta?.assignedTier, mandatory.length > 0 ? `Full Plan · ${mandatory.length} SKUs` : '—');
    const totalScore = data.bodyScore;

    const heightCm = profile.height ?? qv('height', 'heightCm');
    const weightKg = profile.weight ?? qv('weight', 'weightKg');

    const profileRows: Array<{ label: string; value: string }> = [
        {
            label: 'Height / Weight',
            value: `${heightCm !== '—' ? `${heightCm} cm` : '—'} / ${weightKg !== '—' ? `${weightKg} kg` : '—'}`,
        },
        { label: 'Diet Type', value: disp(profile.diet) },
        { label: 'Occupation / Activity', value: disp(profile.occupationActivity) },
        {
            label: 'Sleep / Stress',
            value: `${disp(profile.sleep)} · Stress: ${disp(profile.stressBand)}`,
        },
        {
            label: 'Primary Goals',
            value: [disp(profile.primaryGoal), disp(profile.secondaryGoal)].filter(v => v !== '—').join(' · ') || '—',
        },
        { label: 'Compliance Likelihood', value: `${qv('complianceLikelihood', 'compliance', 'tabletTolerance')} · Tablet tolerance: ≤${qv('tabletCount', 'maxTablets', sv(mandatory.length || '—'))}/day` },
        {
            label: 'Alcohol / Smoking',
            value: `Alcohol: ${disp(profile.alcohol)} · Smoking: ${disp(profile.smoking)}`,
        },
        { label: 'Medications', value: disp(profile.medications) },
    ];

    const DOMAIN_ORDER = ['Energy', 'Nutrient', 'Inflammation', 'Sleep', 'Metabolic', 'Gut', 'Hormonal', 'Immune'];
    const domainScores = asObj(data.domainScores);
    const domainScoresMap: Record<string, number> = {};
    if (domainScores) {
        for (const key of DOMAIN_ORDER) {
            const val = domainScores[key] ?? domainScores[key.toLowerCase()] ?? domainScores[key.toUpperCase()];
            if (val != null) domainScoresMap[key] = Number(val);
        }
        for (const [k, v] of Object.entries(domainScores)) {
            if (!DOMAIN_ORDER.find(d => d.toLowerCase() === k.toLowerCase()) && typeof v === 'number') {
                domainScoresMap[k] = Number(v);
            }
        }
    }

    const labClinicalNotes: Record<string, string> = {};
    interface LabRow { name: string; clinicalNote?: string }
    const labRows: LabRow[] = [];
    if (Array.isArray(data.labs)) {
        for (const item of data.labs as unknown[]) {
            const o = asObj(item);
            if (o) labRows.push({ name: sv(o.name), clinicalNote: (o.clinicalNote ?? o.note) as string | undefined });
        }
    } else {
        const o = asObj(data.labs);
        if (o) {
            for (const [key, val] of Object.entries(o)) {
                const vo = asObj(val);
                if (vo) labRows.push({ name: key, clinicalNote: (vo.clinicalNote ?? vo.note) as string | undefined });
                else labRows.push({ name: key });
            }
        }
    }
    labRows.forEach((row, i) => {
        labClinicalNotes[labNoteKey(i, row.name)] = row.clinicalNote ?? '';
    });

    const base: DoctorReportDraft = {
        patientBanner: {
            patientName: data.userName,
            ageSex: ageGender,
            bmiWaist,
            bodyScoreDisplay: totalScore != null ? `${totalScore} / 100` : '—',
            planTier,
        },
        profileRows,
        bodyScore: totalScore,
        domainScores: domainScoresMap,
        labClinicalNotes,
        signOff: {
            reviewedBy: data.doctorDefaults?.name ?? '',
            registrationNo: data.doctorDefaults?.registrationNumber ?? '',
            dateOfReview: '',
            signature: '',
        },
        modRows: [
            { sku: '', action: '', modifiedValue: '', clinicalReason: '', initials: '' },
            { sku: '', action: '', modifiedValue: '', clinicalReason: '', initials: '' },
            { sku: '', action: '', modifiedValue: '', clinicalReason: '', initials: '' },
        ],
        customStackRows: [],
        removedMandatoryRows: [],
        removedOptionalRows: [],
        customBoosterRows: [],
        doctorNote: data.doctorNote ?? '',
    };

    const saved = data.doctorReportOverrides as Partial<DoctorReportDraft> | null | undefined;
    if (!saved) return base;

    return {
        patientBanner: { ...base.patientBanner, ...saved.patientBanner },
        profileRows: saved.profileRows?.length ? saved.profileRows : base.profileRows,
        bodyScore: saved.bodyScore !== undefined ? saved.bodyScore : base.bodyScore,
        domainScores: { ...base.domainScores, ...(saved.domainScores ?? {}) },
        labClinicalNotes: { ...base.labClinicalNotes, ...saved.labClinicalNotes },
        signOff: {
            ...base.signOff,
            ...(saved.signOff ?? {}),
            reviewedBy: saved.signOff?.reviewedBy || base.signOff.reviewedBy,
            registrationNo: saved.signOff?.registrationNo || base.signOff.registrationNo,
            dateOfReview: saved.signOff?.dateOfReview || base.signOff.dateOfReview,
            signature: saved.signOff?.signature || base.signOff.signature,
        },
        modRows: saved.modRows?.length === 3 ? saved.modRows : base.modRows.map((r, i) => ({ ...r, ...(saved.modRows?.[i] ?? {}) })),
        customStackRows: Array.isArray(saved.customStackRows) ? saved.customStackRows.map((row) => ({
            sku: sv((row as Record<string, unknown>)?.sku, ''),
            name: sv((row as Record<string, unknown>)?.name, ''),
            dosage: sv((row as Record<string, unknown>)?.dosage, ''),
            frequency: sv((row as Record<string, unknown>)?.frequency, ''),
            duration: sv((row as Record<string, unknown>)?.duration, ''),
            trigger: sv((row as Record<string, unknown>)?.trigger, ''),
            rationale: sv((row as Record<string, unknown>)?.rationale, ''),
        })) : base.customStackRows,
        removedMandatoryRows: Array.isArray(saved.removedMandatoryRows)
            ? saved.removedMandatoryRows.map(v => Number(v)).filter(v => Number.isInteger(v) && v >= 0)
            : base.removedMandatoryRows,
        removedOptionalRows: Array.isArray(saved.removedOptionalRows)
            ? saved.removedOptionalRows.map(v => Number(v)).filter(v => Number.isInteger(v) && v >= 0)
            : base.removedOptionalRows,
        customBoosterRows: Array.isArray(saved.customBoosterRows) ? saved.customBoosterRows.map((row) => ({
            sku: sv((row as Record<string, unknown>)?.sku, ''),
            name: sv((row as Record<string, unknown>)?.name, ''),
            dosage: sv((row as Record<string, unknown>)?.dosage, ''),
            frequency: sv((row as Record<string, unknown>)?.frequency, ''),
            duration: sv((row as Record<string, unknown>)?.duration, ''),
            trigger: sv((row as Record<string, unknown>)?.trigger, ''),
            rationale: sv((row as Record<string, unknown>)?.rationale, ''),
        })) : base.customBoosterRows,
        // Empty-string override (draft saved before an approval note existed) must not
        // permanently mask a real approval note — fall back to it like the nullish case.
        doctorNote: saved.doctorNote || base.doctorNote,
    };
}
