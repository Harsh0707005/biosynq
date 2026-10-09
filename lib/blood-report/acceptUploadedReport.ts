/**
 * What happens when a report is taken as uploaded, with no automated check in front of it.
 *
 * The team is told and the plan is rebuilt with the
 * new report in it, unless a doctor has already approved the plan, in which case replacing it
 * behind their back would undo their work and an admin regenerates it deliberately.
 */
import { prisma } from '@/lib/prisma/db';
import { enqueueAndDispatch } from '@/lib/ipd/worker';
import { notifyAdminsBloodReportUploaded } from '@/lib/whatsapp/journey/adminMessages';

/** Plans still being built or reviewed internally; anything later has been through a doctor. */
const REGENERATE_FROM_STATES = ['DATA_CAPTURED', 'STACK_GENERATED', 'IPD_GENERATED'];

export async function acceptUploadedReport(input: { userId: string; filename: string }): Promise<void> {
    const user = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { name: true, phoneNumber: true, whatsappNumber: true },
    });

    void notifyAdminsBloodReportUploaded({
        userId: input.userId,
        patientName: user?.name || 'Unknown patient',
        patientPhone: user?.phoneNumber || user?.whatsappNumber || null,
        filename: input.filename || 'Blood report',
    });

    const ipd = await prisma.iPD.findFirst({
        where: { userId: input.userId },
        orderBy: { version: 'desc' },
        select: { id: true, state: true },
    });
    if (ipd && REGENERATE_FROM_STATES.includes(ipd.state)) {
        enqueueAndDispatch({
            userId: input.userId,
            ipdId: ipd.id,
            triggeredBy: 'admin',
        }).catch((err) => console.error('[acceptUploadedReport] IPD regen enqueue failed:', err));
    }
}
