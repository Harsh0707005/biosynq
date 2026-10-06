/**
 * Whether an uploaded blood report is read and checked for the markers the plan needs.
 *
 * Switched off for now: the automated check turned people away over panels a clinician would
 * happily have worked without, so reports are accepted as uploaded and our team follows up by
 * message if something is actually missing. The reading code is left in place so turning this
 * back on is a deploy-time setting, not a rewrite.
 *
 * Set PLAN_MARKER_CHECK_ENABLED=true to bring the automated check back.
 */
export function isPlanMarkerCheckEnabled(): boolean {
    return process.env.PLAN_MARKER_CHECK_ENABLED === 'true';
}
