import type { WhatsAppTemplate } from '@/components/admin/whatsapp/chatMessageRendering';

const PLACEHOLDER_RE = /\{\{([^}]+)\}\}/g;

/** Body/button values are derived per recipient on the server — send no components. */
export const SERVER_BUILT_TEMPLATE_NAMES = [
    'payment_template_detailed',
    'user_month2_ready',
    'user_mark_day1',
    'user_month1_complete',
    'day_tracker_confirmation_marked',
    'day_tracker_confirmation_not_marked',
    'user_reminder_activate_optin',
] as const;

/** Button URL {{1}} is a server-minted magic link — hide the raw input. */
export const AUTO_LINK_BUTTON_TEMPLATE_NAMES = [
    'founders_image_new',
    'questionnaire_blood_test1',
    'schedule_bloodwork',
    'sequence_message2_bloodwork2',
    'sequence_message3_pending_bloodwork',
    'sequence_message3_pending_questionnaire',
] as const;

/** First body placeholder is the recipient's name. */
export const NAME_AUTOFILL_TEMPLATE_NAMES = [
    'founders_video',
    'founders_image_new',
    'sequence_message2_bloodwork2',
    'sequence_message3_noreply',
    'sequence_message3_pending_questionnaire',
    'sequence_message3_pending_bloodwork',
] as const;

export type SendVariable = {
    key: string;
    label: string;
    kind: 'placeholder' | 'buttonUrlVar';
};

export type SendTemplateParam =
    | { type: 'text'; text: string; parameter_name?: string }
    | { type: 'image'; image: { link: string } }
    | { type: 'video'; video: { link: string } }
    | { type: 'document'; document: { link: string } };

export type SendTemplateComponent = {
    type: 'body' | 'header' | 'button';
    sub_type?: 'url' | 'quick_reply';
    index?: string;
    parameters: SendTemplateParam[];
};

export function isApprovedTemplate(template: WhatsAppTemplate): boolean {
    return String(template.status).toUpperCase() === 'APPROVED';
}

export function isServerBuiltTemplate(name: string): boolean {
    return (SERVER_BUILT_TEMPLATE_NAMES as readonly string[]).includes(name);
}

export function hidesButtonUrlVars(name: string): boolean {
    return (AUTO_LINK_BUTTON_TEMPLATE_NAMES as readonly string[]).includes(name);
}

export function shouldAutofillRecipientName(name: string): boolean {
    return (NAME_AUTOFILL_TEMPLATE_NAMES as readonly string[]).includes(name);
}

export function firstNameFromDisplayName(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) return '';
    return trimmed.split(/\s+/)[0] || trimmed;
}

export function serverBuiltHint(name: string): string {
    switch (name) {
        case 'day_tracker_confirmation_marked':
            return 'First name and current tracker day are filled from their marked Day 1 start date.';
        case 'day_tracker_confirmation_not_marked':
            return 'First name and assumed day are filled automatically. Users who already marked Day 1 are skipped.';
        case 'user_mark_day1':
            return 'First name and Day 1 tracker link are filled automatically.';
        case 'user_month1_complete':
            return 'First name and start-day tracker link are filled automatically.';
        case 'user_month2_ready':
            return 'First name and Month 2 Review & Pay link are filled automatically.';
        case 'payment_template_detailed':
            return 'Amount, supplement count and payment link are filled from this user’s IPD.';
        case 'user_reminder_activate_optin':
            return 'First name is filled automatically. Quick replies are handled when the user taps them.';
        default:
            return 'Dynamic values for this template are filled on the server. No manual inputs needed.';
    }
}

export function listSendVariables(template: WhatsAppTemplate | null): SendVariable[] {
    if (!template?.components) return [];
    const out: SendVariable[] = [];

    template.components.forEach((component, componentIndex) => {
        if (component.text) {
            const matches = [...component.text.matchAll(PLACEHOLDER_RE)];
            matches.forEach((m) =>
                out.push({
                    key: `c${componentIndex}_p${m[1]}`,
                    label: `Value for {{${m[1]}}}`,
                    kind: 'placeholder',
                })
            );
        }
        component.buttons?.forEach((button, buttonIndex) => {
            if (!button.url) return;
            const matches = [...button.url.matchAll(PLACEHOLDER_RE)];
            matches.forEach((m) =>
                out.push({
                    key: `c${componentIndex}_b${buttonIndex}_p${m[1]}`,
                    label: `Button URL variable {{${m[1]}}} (${button.text})`,
                    kind: 'buttonUrlVar',
                })
            );
        });
    });

    return Array.from(new Map(out.map((item) => [item.key, item])).values());
}

export function templateHasMediaHeader(template: WhatsAppTemplate | null): boolean {
    if (!template?.components) return false;
    return template.components.some(
        (component) => component.type === 'HEADER' && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(component.format || '')
    );
}

export function buildSendTemplateComponents(
    template: WhatsAppTemplate,
    values: Record<string, string>,
    headerMediaLink: string
): SendTemplateComponent[] {
    if (isServerBuiltTemplate(template.name)) return [];

    const out: SendTemplateComponent[] = [];
    (template.components || []).forEach((component, componentIndex) => {
        if (component.type === 'BODY' && component.text) {
            const matches = [...component.text.matchAll(PLACEHOLDER_RE)];
            if (matches.length) {
                out.push({
                    type: 'body',
                    parameters: matches.map((m) => {
                        const isNamed = !/^\d+$/.test(m[1]);
                        return {
                            type: 'text',
                            text: values[`c${componentIndex}_p${m[1]}`] || '',
                            ...(isNamed ? { parameter_name: m[1] } : {}),
                        };
                    }),
                });
            }
        }
        if (component.type === 'HEADER') {
            if (component.format === 'TEXT' && component.text) {
                const matches = [...component.text.matchAll(PLACEHOLDER_RE)];
                if (matches.length) {
                    out.push({
                        type: 'header',
                        parameters: matches.map((m) => {
                            const isNamed = !/^\d+$/.test(m[1]);
                            return {
                                type: 'text',
                                text: values[`c${componentIndex}_p${m[1]}`] || '',
                                ...(isNamed ? { parameter_name: m[1] } : {}),
                            };
                        }),
                    });
                }
            }
            if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(component.format || '') && headerMediaLink.trim()) {
                const format = component.format?.toLowerCase() as 'image' | 'video' | 'document';
                if (format === 'image') {
                    out.push({ type: 'header', parameters: [{ type: 'image', image: { link: headerMediaLink.trim() } }] });
                }
                if (format === 'video') {
                    out.push({ type: 'header', parameters: [{ type: 'video', video: { link: headerMediaLink.trim() } }] });
                }
                if (format === 'document') {
                    out.push({
                        type: 'header',
                        parameters: [{ type: 'document', document: { link: headerMediaLink.trim() } }],
                    });
                }
            }
        }
        if (component.type === 'BUTTONS' && component.buttons) {
            component.buttons.forEach((button, buttonIndex) => {
                if (button.type !== 'URL' || !button.url) return;
                const matches = [...button.url.matchAll(PLACEHOLDER_RE)];
                if (!matches.length) return;
                out.push({
                    type: 'button',
                    sub_type: 'url',
                    index: String(buttonIndex),
                    parameters: matches.map((m) => ({
                        type: 'text',
                        text: values[`c${componentIndex}_b${buttonIndex}_p${m[1]}`] || '',
                    })),
                });
            });
        }
    });
    return out;
}

export function hasBlankBodyOrHeaderText(components: SendTemplateComponent[]): boolean {
    return components.some(
        (c) =>
            (c.type === 'body' || c.type === 'header') &&
            c.parameters.some((p) => p.type === 'text' && !p.text.trim())
    );
}

export function templateBodyPreview(template: WhatsAppTemplate | null): string | null {
    const text = template?.components?.find((c) => c.type === 'BODY')?.text;
    return text?.trim() ? text.trim() : null;
}
