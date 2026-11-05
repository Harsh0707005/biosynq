import { prisma } from '@/lib/prisma/db';
import { Prisma } from '@prisma/client';
import type { IPDSection } from '@/lib/ipd/generateIPD';
import type { IPDStackState } from '@/lib/ipd/ipdAgentEdit';
import { resetAdminApprovalFields } from '@/lib/ipd/adminApproval';

export interface SaveIPDVersionInput {
    sourceIpdId: string;
    sections: IPDSection[];
    stack?: IPDStackState;
    pricing?: Record<string, unknown> | null;
    summary?: string;
    lastUserMessage?: string;
}

export interface SaveIPDVersionResult {
    success: boolean;
    error?: string;
    ipdId?: string;
    version?: number;
    sectionCount?: number;
}

export async function saveIPDAsNewVersion(input: SaveIPDVersionInput): Promise<SaveIPDVersionResult> {
    const ipd = await prisma.iPD.findUnique({
        where: { id: input.sourceIpdId },
    });
    if (!ipd) return { success: false, error: 'IPD not found' };
    if (!input.sections.length) return { success: false, error: 'No sections to save' };

    const clinicalEval = (ipd.clinicalEvaluation ?? {}) as Record<string, unknown>;
    const ipdMeta = (clinicalEval.ipdMetadata ?? {}) as Record<string, unknown>;
    const savedStack = (clinicalEval.stack ?? { mandatory: [], optional: [] }) as IPDStackState;

    const updatedClinical: Prisma.InputJsonValue = JSON.parse(
        JSON.stringify(
            resetAdminApprovalFields({
                ...clinicalEval,
                ipdSections: input.sections,
                stack: input.stack ?? savedStack,
                ipdMetadata: {
                    ...ipdMeta,
                    lastChatEditAt: new Date().toISOString(),
                    lastChatEditSummary: input.summary ?? null,
                    lastChatEditMessage: input.lastUserMessage ?? null,
                    sourceIpdIdForEdit: input.sourceIpdId,
                    sourceVersionForEdit: ipd.version,
                },
            }),
        ),
    );

    const latestVersionRow = await prisma.iPD.findFirst({
        where: { userId: ipd.userId },
        orderBy: { version: 'desc' },
        select: { version: true },
    });
    const nextVersion = (latestVersionRow?.version ?? 0) + 1;

    const createdIpd = await prisma.iPD.create({
        data: {
            userId: ipd.userId,
            version: nextVersion,
            state: ipd.state,
            reportType: ipd.reportType,
            // Both default on the model, so leaving them out quietly moved a Month 2 plan back to
            // cycle 1 and dropped the founders discount. Carry them from the version being edited.
            cycleNumber: ipd.cycleNumber,
            foundersDiscount: ipd.foundersDiscount,
            questionnaire: (ipd.questionnaire ?? {}) as Prisma.InputJsonValue,
            secondaryQuestionnaire: (ipd.secondaryQuestionnaire ?? {}) as Prisma.InputJsonValue,
            clinicalEvaluation: updatedClinical,
            bodyScores: ipd.bodyScores as Prisma.InputJsonValue,
            nutrientPlan: ipd.nutrientPlan as Prisma.InputJsonValue,
            ...(ipd.labs != null ? { labs: ipd.labs as Prisma.InputJsonValue } : {}),
            ...(input.pricing != null
                ? { pricing: JSON.parse(JSON.stringify(input.pricing)) as Prisma.InputJsonValue }
                : ipd.pricing != null
                  ? { pricing: ipd.pricing as Prisma.InputJsonValue }
                  : {}),
            ...(ipd.rulebookVersions != null
                ? { rulebookVersions: ipd.rulebookVersions as Prisma.InputJsonValue }
                : {}),
        },
    });

    await prisma.iPDChangeLog.create({
        data: {
            ipdId: createdIpd.id,
            actor: 'admin',
            action: 'chat_edit',
            summary:
                input.summary?.trim() ||
                `IPD saved from chat edit (${input.sections.length} sections)`,
            diff: JSON.parse(
                JSON.stringify({
                    sourceIpdId: input.sourceIpdId,
                    sourceVersion: ipd.version,
                    createdIpdId: createdIpd.id,
                    createdVersion: createdIpd.version,
                    sectionCount: input.sections.length,
                    stackMandatory: (input.stack ?? savedStack).mandatory.length,
                    lastUserMessage: input.lastUserMessage ?? null,
                }),
            ) as Prisma.InputJsonValue,
        },
    });

    return {
        success: true,
        ipdId: createdIpd.id,
        version: createdIpd.version,
        sectionCount: input.sections.length,
    };
}
