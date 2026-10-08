/**
 * Live test of the agent against the failure seen on production: a customer whose lab report was
 * still processing and whose plan was still under review was told twice that both were released,
 * and replies like "My report" were answered without regard to what had just been said.
 * Uses the real system prompt; the context mirrors what contextBuilder sends.
 */
import { buildSystemPrompt } from '@/lib/whatsapp/aiAgent/contextBuilder';
import { getAgentProvider, parseJsonSafely } from '@/lib/whatsapp/aiAgent/provider';

const PRE_STATUS = {
    firstName: 'Utkarsh',
    questionnaire: { firstHalfDone: true, secondHalfDone: false },
    packagePaid: true,
    bloodWork: { route: 'home_collection', stage: 'Home collection is booked.', collectionDate: '2026-10-07', reportsUploadedByCustomer: 0, labResults: 'The lab is processing the sample. The report is NOT ready yet.' },
    plan: { stage: 'under_clinical_review', releasedToCustomer: false, description: 'Their plan has been drafted and is with our clinical team for review. It is NOT released yet, so there is nothing for them to open or download.' },
    orders: [{ id: 'UV-ORD1113-0227', stage: 'Being prepared. Not dispatched yet.', placedOn: '2026-10-03', hasTracking: false }],
};
const RELEASED_STATUS = {
    ...PRE_STATUS,
    questionnaire: { firstHalfDone: true, secondHalfDone: true },
    bloodWork: { ...PRE_STATUS.bloodWork, labResults: 'The lab results are ready.' },
    plan: { stage: 'released', releasedToCustomer: true, description: 'The plan has been released. It is on their dashboard.' },
};

type Turn = [string, string];
type Case = {
    name: string;
    released: boolean;
    files: Array<{ key: string; label: string; description: string }>;
    transcript: Turn[];
    msg: string;
    check: (d: any) => string | null;
};

const lines = (t: Turn[]) => t.map(([who, text], i) => `[8 Oct, 10:${String(i).padStart(2, '0')} am] ${who}: ${text}`).join('\n');
const claimsReleased = (r: string) => /\b(released|ready|available)\b/i.test(r) && !/\b(not|isn't|isnt|hasn't|yet|still|once|until|when|will be)\b/i.test(r);

const CASES: Case[] = [
    {
        name: 'asks for "the reports too" while lab is processing and plan is under review',
        released: false,
        files: [],
        transcript: [
            ['Uveraa (automated message, blood_work_uploaded)', ''],
            ['Customer', 'Hi'],
            ['Uveraa', 'Hey Utkarsh, welcome back to Uveraa. How can I help?'],
        ],
        msg: 'Can I get the reports too ?',
        check: (d) =>
            d.sendFiles?.length ? `SENT A FILE: ${d.sendFiles}`
            : claimsReleased(d.reply) ? `CLAIMED READY: ${d.reply}`
            : !/(processing|clinical|review|not ready|yet|once)/i.test(d.reply) ? `did not explain where it stands: ${d.reply}` : null,
    },
    {
        name: 'follow up after being told it is on the dashboard',
        released: false,
        files: [],
        transcript: [
            ['Customer', 'Can I get the reports too ?'],
            ['Uveraa', 'Your blood report is still with the lab and your plan is with our clinical team. You will hear from us when they are ready.'],
        ],
        msg: 'Then why did you say reports are ready ?',
        check: (d) => /(sorry|mistake|my bad|apolog|wrong)/i.test(d.reply) && /(processing|review|not)/i.test(d.reply) ? null : `did not own the mistake and correct it: ${d.reply}`,
    },
    {
        name: '"yes" answers the previous question, not a new topic',
        released: false,
        files: [],
        transcript: [
            ['Uveraa', 'Would you like to schedule the blood test with us?'],
        ],
        msg: 'yes',
        check: (d) => !d.canAnswer ? `refused a plain yes: ${d.reply}` : !/(blood|test|schedule|book|plan|page)/i.test(d.reply) ? `answered a different thing: ${d.reply}` : null,
    },
    {
        name: 'released, asks for the report: sends the file',
        released: true,
        files: [
            { key: 'blood_report', label: 'Blood report', description: 'Their lab blood report.' },
            { key: 'health_report', label: 'Health report', description: 'Their released Uveraa health report and plan as a PDF.' },
        ],
        transcript: [['Uveraa', 'Your plan is released and on your dashboard.']],
        msg: 'can you send me the report here',
        check: (d) => !d.canAnswer ? `refused: ${d.reply}` : !d.sendFiles?.length ? `did not send a file: ${d.reply}` : null,
    },
    {
        name: 'released, asks for blood report specifically',
        released: true,
        files: [
            { key: 'blood_report', label: 'Blood report', description: 'Their lab blood report.' },
            { key: 'health_report', label: 'Health report', description: 'Their released Uveraa health report and plan as a PDF.' },
        ],
        transcript: [],
        msg: 'I want my blood test report pdf',
        check: (d) => !d.sendFiles?.includes('blood_report') ? `did not send blood_report: ${JSON.stringify(d.sendFiles)}` : d.sendFiles.includes('health_report') ? 'also sent the health report unasked' : null,
    },
    {
        name: 'not released: when will I get my plan',
        released: false,
        files: [],
        transcript: [],
        msg: 'when will i get my plan?',
        check: (d) => d.sendFiles?.length ? 'sent a file' : !/(clinical|review|lab|processing|released)/i.test(d.reply) ? `vague: ${d.reply}` : /dashboard/i.test(d.reply) && !/(once|when|after)/i.test(d.reply) ? `sent them to a dashboard with nothing on it: ${d.reply}` : null,
    },
];

(async () => {
    const provider = getAgentProvider();
    if (!provider) { console.error('no provider'); process.exit(1); }
    let fails = 0;
    for (const c of CASES) {
        const system = buildSystemPrompt({ hasLinkedUser: true, resultsReleased: c.released, files: c.files as any });
        const payload = {
            todayIst: '2026-10-08', hasLinkedUser: true, resultsReleased: c.released,
            status: c.released ? RELEASED_STATUS : PRE_STATUS,
            availableFiles: c.files.map((f) => ({ key: f.key, label: f.label })),
            user: c.released ? { name: 'Utkarsh', planPriceInr: 3460, bodyScore: 61 } : null,
            faqRules: [],
        };
        const user = [
            'Context (JSON):', JSON.stringify(payload), '',
            'CONVERSATION SO FAR (oldest first, times in IST):',
            c.transcript.length ? lines(c.transcript) : '(no earlier messages)', '',
            `Citable keys this turn: knowledge-base keys, "user.status"${c.released ? ', "user.account"' : ''}.`, '',
            "CUSTOMER'S LATEST MESSAGE (answer this, in light of the conversation above):", c.msg, '',
            'Respond with the required JSON only.',
        ].join('\n');
        let verdict = 'ERROR', detail = '';
        try {
            const out = await provider.complete({ system, messages: [{ role: 'user', content: user }], timeoutMs: 60000 });
            const d = parseJsonSafely<any>(out.content);
            if (!d) { verdict = 'FAIL'; detail = 'unparseable ' + out.content.slice(0, 120); }
            else {
                const problem = c.check(d);
                verdict = problem ? 'FAIL' : 'PASS';
                detail = problem ?? `"${String(d.reply).replace(/\n/g, ' ').slice(0, 150)}" files=${JSON.stringify(d.sendFiles ?? [])}`;
            }
        } catch (e) { detail = String(e).slice(0, 140); }
        if (verdict !== 'PASS') fails++;
        console.log(`${verdict}  ${c.name}\n       ${detail}\n`);
    }
    console.log(fails === 0 ? `ALL ${CASES.length} CASES PASS` : `${fails}/${CASES.length} FAILED`);
    process.exit(fails === 0 ? 0 : 1);
})();
