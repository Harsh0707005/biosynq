/**
 * The automated WhatsApp templates that used to go out on their own, kept only so old messages in a
 * conversation can still be described by what they were (the support agent's transcript reads
 * this). Nothing in the code sends these any more; do not add new entries.
 */

export type AutomationAudience = 'customer' | 'admin' | 'doctor';

/**
 * active       — goes out when its trigger fires
 * off_by_flag  — written and wired, but only runs when an environment flag is set
 * disabled     — the sender exists and is deliberately not called
 * placeholder  — called, but sends nothing yet (waiting for an approved Meta template)
 * manual_only  — only ever sent by an admin from the Send Message screen
 */
export type AutomationStatus = 'active' | 'off_by_flag' | 'disabled' | 'placeholder' | 'manual_only';

export type AutomationStage =
    | 'Sign-in'
    | 'Lead nudges'
    | 'Questionnaire'
    | 'Blood work'
    | 'Plan & payment'
    | 'Orders & shipping'
    | 'Daily reminders'
    | 'Admin alerts'
    | 'Doctor alerts';

export interface AutomationEntry {
    id: string;
    /** Plain-language name for the table. */
    name: string;
    /** The Meta template name, or null where nothing is sent yet. */
    template: string | null;
    audience: AutomationAudience;
    stage: AutomationStage;
    status: AutomationStatus;
    /** What causes it: an action someone takes, or a condition the tick looks for. */
    trigger: string;
    /** When it goes out relative to that trigger. */
    timing: string;
    /** Who is skipped, and how often it can repeat. */
    rules: string;
    /** Where the behaviour lives. */
    source: string;
    /** Anything worth knowing that the columns above do not say. */
    note?: string;
}

export const AUTOMATION_REGISTRY: AutomationEntry[] = [
    // ── Sign-in ─────────────────────────────────────────────────────────────────
    {
        id: 'login_otp',
        name: 'Login code',
        template: 'uveraa_login_otp',
        audience: 'customer',
        stage: 'Sign-in',
        status: 'active',
        trigger: 'Someone asks for a sign-in code with their mobile number, or confirms a changed number.',
        timing: 'Immediately.',
        rules: 'Every request. Codes expire and are limited in attempts (WHATSAPP_OTP_* settings).',
        source: 'lib/whatsapp/sendLoginOtp.ts, sendPhoneChangeOtp.ts',
    },

    // ── Lead nudges / questionnaire ─────────────────────────────────────────────
    {
        id: 'rb_questionnaire_started',
        name: 'Finish your health profile',
        template: 'sequence_message3_pending_questionnaire',
        audience: 'customer',
        stage: 'Questionnaire',
        status: 'active',
        trigger: 'They saved their first questionnaire answer but the questionnaire is not marked submitted.',
        timing: '2 hours after the first answer; a second time 48 hours after the first nudge.',
        rules:
            'Up to two per person. After the second, the chat is flagged in the Inbox as cold instead. Skipped while an admin is handling the chat. "Submitted" is recorded when the 40% half is finished, so people between the two halves are included.',
        source: 'lib/whatsapp/journey/triggers/phase1.ts',
        note: 'The button logs them in and sends them to wherever they have got to (order page, plan page or the questionnaire).',
    },
    {
        id: 'rc_blood_work_pending',
        name: 'Book your blood work',
        template: 'sequence_message3_pending_bloodwork',
        audience: 'customer',
        stage: 'Blood work',
        status: 'active',
        trigger: 'The questionnaire was submitted and they still have no blood report of any kind.',
        timing: '120 hours (5 days) after the questionnaire was submitted.',
        rules: 'Once per person. Skipped while an admin is handling the chat.',
        source: 'lib/whatsapp/journey/triggers/phase1.ts',
    },
    {
        id: 'founders_followup',
        name: 'Founders campaign follow-up',
        template: 'questionnaire_blood_test1',
        audience: 'customer',
        stage: 'Lead nudges',
        status: 'active',
        trigger:
            'An admin sent the founders_video or founders_image_new template to them from Send Message.',
        timing: '4 hours after that send.',
        rules:
            'Only if they have not started the questionnaire and have no blood report. Once per person. Skipped while an admin is handling the chat.',
        source: 'lib/whatsapp/journey/triggers/foundersFollowUp.ts',
    },
    {
        id: 'part2_reminder',
        name: 'Finish the rest of your questionnaire',
        template: 'part2_questionnaire_reminder',
        audience: 'customer',
        stage: 'Questionnaire',
        status: 'off_by_flag',
        trigger: 'They paid, arranged their blood work, and have not finished the second half of the questionnaire.',
        timing: 'At least 24 hours after their blood work was arranged.',
        rules: 'Once per person. Runs only when PART2_REMINDER_ENABLED=true on the server.',
        source: 'lib/whatsapp/journey/part2Reminder.ts',
        note: 'Template approved by Meta. Switch on by setting the flag and reloading the app.',
    },
    {
        id: 'welcome_founding',
        name: 'Founding cohort welcome',
        template: 'welcome_3_080526',
        audience: 'customer',
        stage: 'Lead nudges',
        status: 'disabled',
        trigger: 'Written to answer a first inbound message to the founding cohort number.',
        timing: 'n/a',
        rules: 'The handler is not called from anywhere, so nothing sends it.',
        source: 'lib/whatsapp/foundingCohortFlow.ts',
    },
    {
        id: 't2_founders_benefits',
        name: 'Founding benefits and step 1',
        template: 'sequence_message1_questionnaire1',
        audience: 'customer',
        stage: 'Lead nudges',
        status: 'disabled',
        trigger: 'Used to follow a first-contact message that has since been retired.',
        timing: 'n/a',
        rules: 'Not wired to any trigger. Kept so the approved copy is not lost.',
        source: 'lib/whatsapp/journey/phase1Messages.ts',
    },
    {
        id: 't3_schedule_blood_test',
        name: 'Schedule your blood test (after questionnaire)',
        template: 'sequence_message2_bloodwork2',
        audience: 'customer',
        stage: 'Blood work',
        status: 'disabled',
        trigger: 'Used to go out the moment the questionnaire was submitted.',
        timing: 'n/a',
        rules:
            'Switched off: in the package flow people have already paid and booked their blood work before they reach the second half. The questionnaire is still recorded as submitted.',
        source: 'lib/whatsapp/journey/phase1Messages.ts (sendT3)',
    },
    {
        id: 'ra_no_reply',
        name: 'No-reply nudge',
        template: 'sequence_message3_noreply',
        audience: 'customer',
        stage: 'Lead nudges',
        status: 'disabled',
        trigger: 'Used to follow a first-contact message that got no reply; that message has been retired.',
        timing: 'n/a',
        rules: 'Not wired to any trigger.',
        source: 'lib/whatsapp/journey/phase1Messages.ts (sendRA)',
    },

    // ── Blood work ──────────────────────────────────────────────────────────────
    {
        id: 'kit_confirmation_request',
        name: 'Approve your supplements',
        template: 'kit_confirmation_request',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'An admin releases the plan to a customer who has paid for the package and not yet confirmed.',
        timing: 'Immediately after release.',
        rules: 'Once per person. The Approve button confirms the kit using the delivery details on file.',
        source: 'lib/whatsapp/journey/kitConfirmationMessages.ts',
    },
    {
        id: 'blood_test_tomorrow_reminder',
        name: 'Blood test tomorrow',
        template: 'blood_test_tomorrow_reminder',
        audience: 'customer',
        stage: 'Blood work',
        status: 'active',
        trigger: 'A home blood collection is booked for the next day.',
        timing: 'From 8 PM IST the evening before.',
        rules: 'Once per booking date.',
        source: 'lib/whatsapp/journey/bloodTestReminder.ts',
    },
    {
        id: 'blood_test_rescheduled',
        name: 'Blood test rescheduled',
        template: 'blood_work_rescheduled',
        audience: 'customer',
        stage: 'Blood work',
        status: 'active',
        trigger: 'An admin changes the date on an already-dated blood test.',
        timing: 'Immediately after the admin saves.',
        rules: 'Every change.',
        source: 'lib/whatsapp/journey/bloodTestScheduleMessages.ts',
    },
    {
        id: 'blood_work_scheduled',
        name: 'Blood collection booked',
        template: 'blood_work_scheduled',
        audience: 'customer',
        stage: 'Blood work',
        status: 'active',
        trigger: 'An admin sets or changes the appointment date on a blood test in Admin → Blood Tests.',
        timing: 'Immediately after the admin saves.',
        rules: 'Once per person. Skipped while an admin is handling the chat.',
        source: 'app/api/admin/blood-tests/route.ts → lib/whatsapp/journey/phase2Messages.ts',
        note: 'It does not go out when a customer books on the website; admins are alerted instead (see Admin alerts).',
    },
    {
        id: 'blood_work_uploaded',
        name: 'Blood report received',
        template: 'blood_work_uploaded',
        audience: 'customer',
        stage: 'Blood work',
        status: 'active',
        trigger: 'A blood report is uploaded by the customer on the order page or the older upload page, or by an admin.',
        timing: 'Immediately.',
        rules: 'Once per person, however many reports they upload. Skipped while an admin is handling the chat.',
        source: 'lib/blood-report/acceptUploadedReport.ts, app/api/blood-test/upload, admin upload routes',
    },
    {
        id: 'p2_biotin_advisory',
        name: 'Biotin advisory before the test',
        template: null,
        audience: 'customer',
        stage: 'Blood work',
        status: 'placeholder',
        trigger: 'A blood collection is booked.',
        timing: '23 to 25 hours before the appointment.',
        rules: 'Evaluated every tick, but it only logs. Nothing is sent until a Meta template is approved.',
        source: 'lib/whatsapp/journey/phase2Tick.ts',
    },
    {
        id: 'p2_morning_reminder',
        name: 'Appointment-day morning reminder',
        template: null,
        audience: 'customer',
        stage: 'Blood work',
        status: 'placeholder',
        trigger: 'It is the appointment day.',
        timing: 'Between 7:00 and 7:59 AM.',
        rules: 'Logs only. Nothing is sent until a Meta template is approved.',
        source: 'lib/whatsapp/journey/phase2Tick.ts',
    },
    {
        id: 'p2_sample_collected',
        name: 'Sample collected',
        template: null,
        audience: 'customer',
        stage: 'Blood work',
        status: 'placeholder',
        trigger: 'An admin marks the blood test as sample collected.',
        timing: 'Immediately.',
        rules: 'Logs only. Nothing is sent until a Meta template is approved.',
        source: 'app/api/admin/blood-tests/route.ts → phase2Messages.ts',
    },
    {
        id: 'p2_results_delayed',
        name: 'Results delayed',
        template: null,
        audience: 'customer',
        stage: 'Blood work',
        status: 'placeholder',
        trigger: 'The sample was collected and results have not arrived.',
        timing: '10 hours after collection.',
        rules: 'Logs only. Nothing is sent until a Meta template is approved.',
        source: 'lib/whatsapp/journey/phase2Tick.ts',
    },

    // ── Plan & payment ──────────────────────────────────────────────────────────
    {
        id: 'plan_released',
        name: 'Your plan is ready',
        template: 'user_report_generated',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'An admin releases the plan to the customer ("Release to User").',
        timing: 'Immediately after release, together with an email.',
        rules: 'Every release. Skipped while an admin is handling the chat.',
        source: 'app/api/admin/ipd/[id]/approve/route.ts → phase3Messages.ts',
    },
    {
        id: 'health_report_pdf',
        name: 'Your health report (PDF)',
        template: 'user_health_report_notification',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'The customer\'s health report is generated or regenerated, which happens when a plan is released.',
        timing: 'Right after the report is stored.',
        rules: 'Every time a report is regenerated. Needs the PDF to render.',
        source: 'lib/ipd/generateAndStoreUserReport.ts → phase3Messages.ts',
        note: 'The PDF cannot render on the production server at the moment (the browser it uses is missing system libraries), so this is logged as "pdf_unavailable" and not sent.',
    },
    {
        id: 'payment_detailed',
        name: 'Review & pay: detailed nudge',
        template: 'payment_template_detailed',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'A plan was released and the customer has no paid order.',
        timing: '2 hours after release.',
        rules:
            'Once per person. Never goes to anyone who has paid, which includes everyone who bought the package, so it does not reach package customers.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'payment_reminder',
        name: 'Review & pay: reminder',
        template: 'payment_template',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'A plan was released and the customer has no paid order.',
        timing: '6 hours after release.',
        rules: 'Once per person. Not sent to anyone who has paid.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'payment_followup',
        name: 'Review & pay: follow-up',
        template: 'payment_template_follow_up',
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'active',
        trigger: 'The 6-hour reminder went out and they still have not paid.',
        timing: '6 hours after the reminder.',
        rules: 'Once per person. Not sent to anyone who has paid.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'p3_plan_followup',
        name: 'Plan ready: 30-minute follow-up',
        template: null,
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'placeholder',
        trigger: 'The plan is ready and unpaid.',
        timing: 'Between 25 minutes and 2 hours after.',
        rules: 'Logs only until a Meta template exists.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'p3_payment_link',
        name: 'Payment link',
        template: null,
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'placeholder',
        trigger: 'The plan is ready and unpaid.',
        timing: '24 hours after.',
        rules: 'Logs only until a Meta template exists.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'p3_doctor_delayed',
        name: 'Doctor review is taking longer',
        template: null,
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'placeholder',
        trigger: 'Blood results came in and no plan has been released.',
        timing: '24 hours after the results.',
        rules: 'Logs only, and because nothing is recorded it is re-evaluated on every tick.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },
    {
        id: 'p3_plan_expiry',
        name: 'Plan expiring and expired',
        template: null,
        audience: 'customer',
        stage: 'Plan & payment',
        status: 'placeholder',
        trigger: 'The plan was ready and is still unpaid.',
        timing: 'Day 5 (expiring) and day 7 (expired).',
        rules: 'Logs only until a Meta template exists.',
        source: 'lib/whatsapp/journey/phase3Tick.ts',
    },

    // ── Orders & shipping ───────────────────────────────────────────────────────
    {
        id: 'order_paid',
        name: 'Payment received',
        template: 'user_order_payment_confirmed',
        audience: 'customer',
        stage: 'Orders & shipping',
        status: 'active',
        trigger: 'A payment is verified: the package at checkout, a kit payment, or an admin marking an order paid.',
        timing: 'Immediately, together with an email.',
        rules: 'Once per order.',
        source: 'app/api/plan/checkout/create-order, app/api/payment/verify, admin mark-paid → phase3Messages.ts',
    },
    {
        id: 'order_shipped',
        name: 'Kit shipped',
        template: 'user_order_shipped',
        audience: 'customer',
        stage: 'Orders & shipping',
        status: 'active',
        trigger: 'Ops marks the order shipped, or the courier webhook reports it.',
        timing: 'Immediately, together with an email.',
        rules: 'Once per order. Carries a tracking button.',
        source: 'app/api/admin/ops/orders/[id]/route.ts, lib/shipping/nimbuspostWebhook.ts',
    },
    {
        id: 'order_delivered',
        name: 'Kit delivered',
        template: 'user_order_delivered',
        audience: 'customer',
        stage: 'Orders & shipping',
        status: 'active',
        trigger: 'Ops marks the order delivered, or the courier webhook reports it.',
        timing: 'Immediately, together with an email.',
        rules: 'Once per order. Carries a "Start Day 1" button.',
        source: 'app/api/admin/ops/orders/[id]/route.ts, lib/shipping/nimbuspostWebhook.ts',
    },

    // ── Daily reminders ─────────────────────────────────────────────────────────
    {
        id: 'day1_optin',
        name: 'Turn on daily reminders',
        template: 'user_day1_reminder_optin',
        audience: 'customer',
        stage: 'Daily reminders',
        status: 'active',
        trigger: 'The customer starts Day 1 in their tracker.',
        timing: 'Immediately.',
        rules: 'Once per person. Needs a paid, delivered kit and reminders switched on in their account.',
        source: 'app/api/tracker/day1/route.ts → medicineReminders/messages.ts',
    },
    {
        id: 'activate_optin',
        name: 'Activate reminders (admin-sent)',
        template: 'user_reminder_activate_optin',
        audience: 'customer',
        stage: 'Daily reminders',
        status: 'manual_only',
        trigger: 'An admin sends it from Send Message after a kit is delivered.',
        timing: 'When the admin sends it.',
        rules: 'Never automatic.',
        source: 'app/api/admin/whatsapp/send-template/route.ts',
    },
    {
        id: 'slot_reminder',
        name: 'Time to take your sachet',
        template: 'user_medicine_reminder',
        audience: 'customer',
        stage: 'Daily reminders',
        status: 'active',
        trigger: 'The clock reaches a slot their kit actually contains.',
        timing:
            'Empty stomach 8:00 · After breakfast 10:00 · During workout at their workout time · After workout 30 minutes later · After dinner 21:00 · Before bed 22:00.',
        rules:
            'Once per slot per day. Needs a paid, delivered kit and reminders on. Workout slots need a workout time set. Stops when Month 1 ends.',
        source: 'lib/whatsapp/medicineReminders/tick.ts, constants.ts',
    },
    {
        id: 'day_end_adherence',
        name: 'End-of-day check-in',
        template: 'user_day_end_adherence',
        audience: 'customer',
        stage: 'Daily reminders',
        status: 'active',
        trigger: 'The clock reaches the evening check-in time.',
        timing: '22:30 every day of Month 1.',
        rules: 'Once per day. Same eligibility as the slot reminders.',
        source: 'lib/whatsapp/medicineReminders/tick.ts',
    },
    {
        id: 'month1_complete',
        name: 'Month 1 complete',
        template: 'user_month1_complete',
        audience: 'customer',
        stage: 'Daily reminders',
        status: 'active',
        trigger: 'It is day 30 of their tracker.',
        timing: 'From 09:00 on day 30, then any later tick that day.',
        rules: 'Once per person. Dose reminders stop afterwards.',
        source: 'lib/whatsapp/medicineReminders/tick.ts',
    },

    // ── Admin alerts ────────────────────────────────────────────────────────────
    {
        id: 'admin_new_ipd',
        name: 'New plan generated',
        template: 'admin_ipd_message',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'The pipeline finishes building a plan for someone.',
        timing: 'Immediately.',
        rules: 'Every generation, including regenerations.',
        source: 'lib/ipd/autoGeneratePipeline.ts, app/api/ipd/generate/route.ts → adminMessages.ts',
    },
    {
        id: 'admin_bw_scheduled',
        name: 'Blood test booked',
        template: 'admin_schedule_bw_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'A customer books a home collection on the order page.',
        timing: 'Immediately.',
        rules: 'Every booking.',
        source: 'app/api/plan/blood-step/schedule/route.ts',
    },
    {
        id: 'admin_bw_updated',
        name: 'Blood test rescheduled',
        template: 'admin_bw_updated_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'A customer changes the date or time of their collection.',
        timing: 'Immediately.',
        rules: 'Only when the slot actually changed.',
        source: 'app/api/booking/update/route.ts',
    },
    {
        id: 'admin_bw_cancelled',
        name: 'Blood test cancelled',
        template: 'admin_bw_cancelled_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'A collection is cancelled by the customer or an admin.',
        timing: 'Immediately.',
        rules: 'Every cancellation.',
        source: 'app/api/booking/cancel/route.ts, app/api/admin/blood-tests/route.ts',
    },
    {
        id: 'admin_bw_uploaded',
        name: 'Blood report uploaded',
        template: 'admin_bw_uploaded_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'A customer uploads a blood report.',
        timing: 'Immediately.',
        rules: 'Every upload.',
        source: 'lib/blood-report/acceptUploadedReport.ts, app/api/blood-test/upload/route.ts',
    },
    {
        id: 'admin_order_ops',
        name: 'Order entered ops',
        template: 'admin_ops_order_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: 'A package is paid, a kit is paid for, an admin marks an order paid, or a customer confirms their kit.',
        timing: 'Immediately.',
        rules: 'Every one of those events.',
        source: 'lib/ops/notifyAdminsOrderEnteredOps.ts and the payment routes',
    },
    {
        id: 'admin_month1_ending',
        name: 'Month 1 ending soon',
        template: 'admin_month1_ending_notification',
        audience: 'admin',
        stage: 'Admin alerts',
        status: 'active',
        trigger: "A customer's first 30-day tracker cycle is about to end.",
        timing: '8 days before the end (cycle day 22) and 5 days before (day 25).',
        rules: 'Each alert once per customer. First cycle only.',
        source: 'lib/whatsapp/journey/month1EndingTick.ts',
    },

    // ── Doctor alerts ───────────────────────────────────────────────────────────
    {
        id: 'doctor_new_case',
        name: 'New case for review',
        template: 'ipd_doctor_notification',
        audience: 'doctor',
        stage: 'Doctor alerts',
        status: 'active',
        trigger: 'An admin sends a plan to the doctor panel, or sends one back for another review.',
        timing: 'Immediately.',
        rules: 'To every active doctor with a phone number.',
        source: 'app/api/admin/ipd/[id]/approve/route.ts → doctorMessages.ts',
    },
];

/** Everything an entry names as a template, for checks against the code. */
export function registeredTemplateNames(): Set<string> {
    return new Set(AUTOMATION_REGISTRY.map((e) => e.template).filter((t): t is string => Boolean(t)));
}

/** What runs the time-based automations, and how often. Matches the server's crontab. */
export const AUTOMATION_SCHEDULE: Array<{ name: string; cadence: string; covers: string }> = [
    {
        name: 'Journey tick',
        cadence: 'Every 15 minutes',
        covers:
            'Lead nudges, founders follow-up, blood-work reminders, plan payment nudges, Month 1 ending alerts, daily medicine reminders and the optional second-half reminder. Runs POST /api/internal/whatsapp-tick.',
    },
    {
        name: 'Admin run-tick',
        cadence: 'Every 2 hours, 8 AM to 8 PM',
        covers: 'The same tick, called through the admin endpoint. Everything it sends is deduplicated, so the overlap does not double-send.',
    },
    {
        name: 'Phase 2 and phase 3 ticks',
        cadence: 'Every 30 minutes',
        covers: 'Blood-work and plan/payment checks only. Also deduplicated.',
    },
    {
        name: 'Event sends',
        cadence: 'Immediately',
        covers: 'Everything marked as an event runs inside the request that causes it, such as a payment, an upload or an admin action.',
    },
];
