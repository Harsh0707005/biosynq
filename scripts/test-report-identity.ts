/**
 * The name and date read off a report decide whether someone is asked to confirm it, so a
 * wrong answer either nags people about their own recent report or quietly accepts a stranger's.
 * These cases use the ways Indian labs actually print names and dates.
 */
import {
    REPORT_STALE_DAYS,
    compareReportName,
    isReportStale,
    reportAgeInDays,
} from '@/lib/blood-report/reportIdentity';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

const NOW = new Date('2026-09-26T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

(async () => {
    // --- names -------------------------------------------------------------
    t('the same name matches', compareReportName('Arjun Singh', 'Arjun Singh') === 'match');
    t('case and spacing do not matter', compareReportName('ARJUN  SINGH', 'arjun singh') === 'match');
    t('a title is ignored', compareReportName('Mr. Arjun Singh', 'Arjun Singh') === 'match');
    t('Mrs is ignored', compareReportName('MRS. KUDRAT KAUR', 'Kudrat Kaur') === 'match');
    t('a relation prefix is ignored', compareReportName('W/O Kudrat Kaur', 'Kudrat Kaur') === 'match');
    t('a dropped middle name still matches', compareReportName('Arjun Kumar Singh', 'Arjun Singh') === 'match');
    t('a reordered name still matches', compareReportName('Singh Arjun', 'Arjun Singh') === 'match');
    t('a surname-only report matches', compareReportName('A. Singh', 'Arjun Singh') === 'match');
    t('a different person is a mismatch', compareReportName('Rahul Verma', 'Arjun Singh') === 'mismatch',
        compareReportName('Rahul Verma', 'Arjun Singh'));
    t('a family member is a mismatch', compareReportName('Priya Nair', 'Arjun Singh') === 'mismatch');
    t('no name on the report is unknown', compareReportName(null, 'Arjun Singh') === 'unknown');
    t('no account name is unknown', compareReportName('Arjun Singh', null) === 'unknown');
    t('an empty account name is unknown', compareReportName('Arjun Singh', '   ') === 'unknown');
    t('initials alone are unknown, not a mismatch', compareReportName('A S', 'Arjun Singh') === 'unknown',
        compareReportName('A S', 'Arjun Singh'));

    // --- dates -------------------------------------------------------------
    t('today is zero days old', reportAgeInDays(daysAgo(0), NOW) === 0);
    t('a week ago is seven days old', reportAgeInDays(daysAgo(7), NOW) === 7);
    t('no date reads as no age', reportAgeInDays(null, NOW) === null);
    t('a junk date reads as no age', reportAgeInDays('not-a-date', NOW) === null);

    t('a fresh report is not stale', !isReportStale(daysAgo(30), NOW));
    t('a report at the limit is not stale', !isReportStale(daysAgo(REPORT_STALE_DAYS), NOW));
    t('a day past the limit is stale', isReportStale(daysAgo(REPORT_STALE_DAYS + 1), NOW));
    t('a year-old report is stale', isReportStale(daysAgo(365), NOW));
    t('a report with no date is never called stale', !isReportStale(null, NOW));

    // The limit the copy quotes has to be the limit the code enforces.
    t('the stale window is three months', REPORT_STALE_DAYS === 90, String(REPORT_STALE_DAYS));

    console.log(fail === 0 ? '\nALL REPORT IDENTITY TESTS PASS' : `\n${fail} FAILED`);
    process.exit(fail === 0 ? 0 : 1);
})();
