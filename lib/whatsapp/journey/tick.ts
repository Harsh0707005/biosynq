import { runMonth1EndingTick } from '@/lib/whatsapp/journey/month1EndingTick';
import { runBloodTestReminders } from '@/lib/whatsapp/journey/bloodTestReminder';
import { runMedicineRemindersTick } from '@/lib/whatsapp/medicineReminders/tick';
import { runCheckoutDropOffs, runQuizDropOffs } from '@/lib/whatsapp/journey/dropOffSequences';
import { runQuestionnairePart2Invites } from '@/lib/whatsapp/journey/questionnairePart2Invite';
import { runKitConfirmationRetries } from '@/lib/whatsapp/journey/kitConfirmationMessages';
import { reconcileCapturedPayments } from '@/lib/payment/confirmCapturedPayment';
import { runRecalibrationTick } from '@/lib/recalibration/tick';

/**
 * Time-based work, called from POST /api/admin/whatsapp/automation/run-tick (manual/admin)
 * and POST /api/internal/whatsapp-tick (system cron). The only WhatsApp template it sends is the
 * evening-before blood test reminder and the invite to finish Part 2 once blood work is booked or uploaded, and the day-21 invite to the next month's check-in; the other automated journey messages were retired. It also emails admins when a Month 1 tracker is about to end and
 * rolls forward pending adherence records.
 */
export async function runWhatsAppAutomationTick(): Promise<{
    bloodTestReminders: { processed: number; actions: string[] };
    month1Ending: { processed: number; actions: string[] };
    medicineReminders: { processed: number; actions: string[] };
    recalibration: Awaited<ReturnType<typeof runRecalibrationTick>>;
    part2Invites: { processed: number; actions: string[] };
    checkoutDropOffs: { processed: number; actions: string[] };
    quizDropOffs: { processed: number; actions: string[] };
    kitConfirmationRetries: { processed: number; actions: string[] };
    payments: { checked: number; confirmed: string[] };
}> {
    const bloodTestReminders = await runBloodTestReminders();
    const month1Ending = await runMonth1EndingTick();
    const medicineReminders = await runMedicineRemindersTick();
    const recalibration = await runRecalibrationTick();
    const part2Invites = await runQuestionnairePart2Invites();
    const checkoutDropOffs = await runCheckoutDropOffs();
    const quizDropOffs = await runQuizDropOffs();
    // Catches anyone whose approval request failed at the one moment it was sent.
    const kitConfirmationRetries = await runKitConfirmationRetries();
    // Money Razorpay took whose order the customer's browser never confirmed.
    const payments = await reconcileCapturedPayments();
    return {
        bloodTestReminders,
        month1Ending,
        medicineReminders,
        recalibration,
        part2Invites,
        checkoutDropOffs,
        quizDropOffs,
        kitConfirmationRetries,
        payments,
    };
}
