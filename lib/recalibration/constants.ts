/**
 * Lives apart from `service.ts` so client components and bulk list code can read it without
 * pulling in Prisma and the whole recalibration pipeline. `service.ts` re-exports it, so the
 * old import path still works and there is only ever one definition.
 */

/** The questionnaire opens this many tracker days into the kit that is ending. */
export const RECALIBRATION_OPENS_ON_DAY = 21;
