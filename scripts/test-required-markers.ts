/**
 * The marker check decides whether someone's own blood report is accepted or whether they are
 * asked to pay for a collection, so a wrong answer either blocks a good report or lets a
 * useless one through. These cases use the marker names labs actually print.
 */
import {
    REQUIRED_MARKER_GROUPS,
    checkRequiredMarkers,
    parseStoredMarkerCheck,
} from '@/lib/blood-report/requiredMarkers';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const m = (...names: string[]) => names.map((name) => ({ name }));

/** A full panel, written the way three different labs print it. */
const THYROCARE = m(
    'Hemoglobin', 'Total Leucocytes Count (WBC)', 'Platelet Count', 'Total RBC',
    'HbA1c', 'Fasting Blood Sugar', 'Total Cholesterol', 'HDL Cholesterol - Direct',
    'LDL Cholesterol - Direct', 'Triglycerides', 'SGPT (ALT)', 'SGOT (AST)',
    'Bilirubin - Total', 'Alkaline Phosphatase (ALP)', 'Creatinine - Serum', 'Urea (Calculated)',
    'Uric Acid', 'TSH - Ultrasensitive', 'Vitamin D (25-OH)', 'Vitamin B-12',
    'HsCRP', 'Ferritin',
);

const DR_LAL = m(
    'HAEMOGLOBIN', 'PLATELET COUNT', 'GLYCATED HAEMOGLOBIN (HBA1C)', 'GLUCOSE, FASTING',
    'CHOLESTEROL TOTAL', 'TRIGLYCERIDES', 'HDL CHOLESTEROL', 'LDL CHOLESTEROL',
    'ALT (SGPT)', 'AST (SGOT)', 'BILIRUBIN TOTAL', 'CREATININE', 'BLOOD UREA NITROGEN (BUN)',
    'URIC ACID', 'THYROID STIMULATING HORMONE (TSH)', '25-OH VITAMIN D (TOTAL)',
    'VITAMIN B12 (COBALAMIN)', 'HIGH SENSITIVITY C-REACTIVE PROTEIN', 'FERRITIN',
);

(async () => {
    t('a full Thyrocare-style panel passes', checkRequiredMarkers(THYROCARE).ok);
    t('a full panel from another lab passes', checkRequiredMarkers(DR_LAL).ok, JSON.stringify(checkRequiredMarkers(DR_LAL).missing));

    // A thyroid-only report is the common case of "I have a recent report" that cannot build a plan.
    const thyroidOnly = checkRequiredMarkers(m('TSH', 'T3 Total', 'T4 Total'));
    t('a thyroid-only report is refused', !thyroidOnly.ok);
    t('the refusal names every panel that is absent', thyroidOnly.missing.length === REQUIRED_MARKER_GROUPS.length - 1,
        JSON.stringify(thyroidOnly.missing.map((x) => x.key)));
    t('a refusal never names a panel the report has', !thyroidOnly.missing.some((x) => x.key === 'tsh'));

    // Missing exactly one panel is the case the email has to get right.
    const noFerritin = checkRequiredMarkers(THYROCARE.filter((x) => x.name !== 'Ferritin'));
    t('one absent panel is refused', !noFerritin.ok);
    t('and only that panel is listed', noFerritin.missing.length === 1 && noFerritin.missing[0].key === 'ferritin',
        JSON.stringify(noFerritin.missing));
    t('the listed panel is worded for a person, not a code', noFerritin.missing[0].label === 'Ferritin');

    // An unreadable file gives no markers at all; the page words that case differently.
    const nothing = checkRequiredMarkers([]);
    t('no markers at all is refused', !nothing.ok);
    t('and reports nothing was read', nothing.markersRead === 0);
    t('null markers do not throw', !checkRequiredMarkers(null).ok);
    t('entries without a name are ignored', checkRequiredMarkers([{ name: '' }, { name: 42 }]).markersRead === 0);

    // Names carry case, punctuation and lab-specific suffixes.
    t('matching ignores case and spacing', checkRequiredMarkers(m('hs crp')).present.includes('hsCrp'));
    t('vitamin B12 matches the hyphenated spelling', checkRequiredMarkers(m('VITAMIN B-12')).present.includes('vitaminB12'));
    t('a cholesterol line alone satisfies the lipid panel', checkRequiredMarkers(m('Cholesterol - Total')).present.includes('lipid'));

    // A word that merely contains a marker name must not count: "Serum Ferritin" should, "x" should not.
    t('an unrelated marker does not satisfy a panel', !checkRequiredMarkers(m('Serum Protein')).present.includes('ferritin'));

    // The stored result is read back on later page loads.
    const stored = parseStoredMarkerCheck(JSON.parse(JSON.stringify(noFerritin)));
    t('a stored check reads back', stored?.ok === false && stored.missing[0]?.label === 'Ferritin');
    t('a junk stored value reads back as nothing', parseStoredMarkerCheck({ nonsense: true }) === null);
    t('a missing stored value reads back as nothing', parseStoredMarkerCheck(null) === null);

    console.log(fail === 0 ? '\nALL REQUIRED MARKER TESTS PASS' : `\n${fail} FAILED`);
    process.exit(fail === 0 ? 0 : 1);
})();
