/**
 * The automation index in the admin panel has to match the code.
 *
 * Finds every Meta template name the senders refer to and checks each one has an entry in the
 * registry, and that no entry names a template the code never mentions. Adding a send without
 * writing it down here fails this.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AUTOMATION_REGISTRY } from '@/lib/whatsapp/journey/automationRegistry';

let fail = 0;
const t = (name: string, ok: boolean, extra = '') => {
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra ? ` — ${extra}` : ''}`);
};

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (/\.tsx?$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
    }
    return out;
}

// Where automatic sends live. The admin "Send Message" screen is manual and is checked separately.
const ROOTS = ['lib/whatsapp', 'lib/blood-report', 'lib/ipd', 'lib/ops', 'lib/shipping', 'app/api'];
const files = ROOTS.flatMap((r) => walk(r)).filter((f) => !f.includes('send-template') && !f.endsWith('lib/whatsapp/templates.ts'));

const NAME = '([a-z][a-z0-9]*(?:_[a-z0-9]+)+)';
const PATTERNS = [
    new RegExp(`templateName\\s*:\\s*'${NAME}'`, 'g'),
    new RegExp(`[A-Z_]*TEMPLATE[A-Z_]*\\s*=\\s*(?:process\\.env\\.\\w+\\s*\\|\\|\\s*)?'${NAME}'`, 'g'),
    new RegExp(`\\bname:\\s*'(sequence_${NAME.slice(1, -1)})'`, 'g'),
    new RegExp(`(?:DAY1_OPTIN|SLOT_REMINDER|DAY_END_ADHERENCE|MONTH1_COMPLETE):\\s*'${NAME}'`, 'g'),
    new RegExp(`PART2_REMINDER_TEMPLATE\\s*=\\s*'${NAME}'`, 'g'),
];

const inCode = new Map<string, string>();
for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of PATTERNS) {
        for (const m of text.matchAll(pattern)) {
            const name = m[1];
            // Skip things that are not template names (event keys, db fields).
            if (!inCode.has(name)) inCode.set(name, file);
        }
    }
}

const registered = new Set(AUTOMATION_REGISTRY.map((e) => e.template).filter(Boolean) as string[]);

console.log(`found ${inCode.size} template names in code, ${registered.size} in the registry\n`);

for (const [name, file] of [...inCode].sort()) {
    t(`${name} is in the registry`, registered.has(name), `used in ${file}`);
}
const manualSource = readFileSync('app/api/admin/whatsapp/send-template/route.ts', 'utf8');
const manualOnly = new Set(AUTOMATION_REGISTRY.filter((e) => e.status === 'manual_only').map((e) => e.template));
for (const name of [...registered].sort()) {
    if (manualOnly.has(name)) {
        t(`${name} (manual) is in the Send Message screen's code`, manualSource.includes(name));
        continue;
    }
    t(`${name} is still referenced by the code`, inCode.has(name), 'the registry names it but no sender does');
}

// Entries are well formed.
const ids = AUTOMATION_REGISTRY.map((e) => e.id);
t('registry ids are unique', new Set(ids).size === ids.length);
for (const e of AUTOMATION_REGISTRY) {
    t(`${e.id} has trigger, timing, rules and source`, Boolean(e.trigger && e.timing && e.rules && e.source));
    if (e.status === 'placeholder') t(`${e.id} (placeholder) names no template`, e.template === null);
}

console.log(fail === 0 ? '\nALL AUTOMATION REGISTRY TESTS PASS' : `\n${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);
