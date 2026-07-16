'use client';

import { FunnelBloodReportPageForMode } from '../blood-report/page';

/** Semantic URL for the "no blood report — book Thyrocare pickup" branch — Meta ads tracking. */
export default function FunnelBloodWorkBookingPage() {
  return <FunnelBloodReportPageForMode forcedInitialMode="schedule" />;
}
