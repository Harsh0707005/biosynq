/** Dashboard access, contact details, and combining several blood reports. */
import { ipdStateAllowsDashboard } from '@/lib/ipd/dashboardAccess';
import { validatePlanContactDetails } from '@/lib/plan/contactDetails';
import { buildContextFromReports } from '@/lib/blood-report/bloodReportContext';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

// ---- the dashboard opens only once a plan is released ----
for (const state of ['DATA_CAPTURED', 'STACK_GENERATED', 'IPD_GENERATED', 'DOCTOR_REVIEW', 'DOCTOR_APPROVED']) {
    t(`${state} does not open the dashboard`, !ipdStateAllowsDashboard(state));
}
for (const state of ['ADMIN_APPROVED', 'ACTIVE_CYCLE', 'REVIEW_WINDOW', 'PAUSED']) {
    t(`${state} opens it`, ipdStateAllowsDashboard(state));
}
t('no plan does not', !ipdStateAllowsDashboard(null) && !ipdStateAllowsDashboard(undefined));

// ---- contact details before payment ----
const good = { email: 'a@b.co', address: '12 Street', city: 'Indore', state: 'MP', pincode: '452011' };
t('complete details pass', validatePlanContactDetails(good) === null);
t('a missing email is refused', validatePlanContactDetails({ ...good, email: '' }) !== null);
t('a malformed email is refused', validatePlanContactDetails({ ...good, email: 'not-an-email' }) !== null);
t('a missing address is refused', validatePlanContactDetails({ ...good, address: '  ' }) !== null);
t('a missing city is refused', validatePlanContactDetails({ ...good, city: '' }) !== null);
t('a missing state is refused', validatePlanContactDetails({ ...good, state: '' }) !== null);
t('a 5-digit pincode is refused', validatePlanContactDetails({ ...good, pincode: '45201' }) !== null);
t('a lettered pincode is refused', validatePlanContactDetails({ ...good, pincode: '45201A' }) !== null);

// ---- several blood reports, one context ----
const at = (d: string) => new Date(`${d}T00:00:00Z`);
const reports = [
    { id: 'r2', reportType: 'uploaded', results: { vitaminD: 30, tsh: 2 }, textualExtract: 'LIPID PANEL ...', createdAt: at('2026-10-02') },
    { id: 'r1', reportType: 'thyrocare', results: { vitaminD: 12, ferritin: 40 }, textualExtract: null, createdAt: at('2026-09-20') },
    { id: 'r3', reportType: 'uploaded', results: null, textualExtract: 'THYROID PANEL ...', createdAt: at('2026-10-04') },
];
const ctx = buildContextFromReports(reports);
t('every report with data contributes', ctx.reportIds.length === 3, ctx.reportIds.join(','));
t('markers from different reports are all there', ctx.labs?.ferritin === 40 && ctx.labs?.tsh === 2);
t('a newer reading of the same marker wins', ctx.labs?.vitaminD === 30);
t('the newest contributing report is the main id', ctx.reportId === 'r3');
t('both transcriptions are kept', (ctx.bloodReportText ?? '').includes('LIPID PANEL') && (ctx.bloodReportText ?? '').includes('THYROID PANEL'));
t('and labelled as separate reports', (ctx.bloodReportText ?? '').includes('Blood report 1 of 2'));
t('there is blood data', ctx.hasBloodData);

const one = buildContextFromReports([reports[0]]);
t('a single report is not wrapped in a header', one.bloodReportText === 'LIPID PANEL ...');
const none = buildContextFromReports([]);
t('no reports means no data', !none.hasBloodData && none.reportId === null && none.reportIds.length === 0);
const empty = buildContextFromReports([{ id: 'x', reportType: 'uploaded', results: null, textualExtract: null, createdAt: at('2026-10-01') }]);
t('an unread report adds nothing', !empty.hasBloodData);

console.log(fail === 0 ? '\nALL PLAN BATCH TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
