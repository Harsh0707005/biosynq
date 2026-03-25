'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

const MESSAGES = [
  'Loading your assessment…',
  'Analyzing your responses…',
  'Preparing detailed insights…',
  'Connecting patterns to your score…',
  'Almost ready…',
];

export default function DeficiencyInsightsPageLoading() {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setMsgIdx((i) => (i + 1) % MESSAGES.length);
    }, 2200);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-linear-to-br from-teal-50 via-white to-cyan-50">
      <Loader2 className="w-12 h-12 text-teal-600 animate-spin mb-6" aria-hidden />
      <p className="text-lg md:text-xl font-semibold text-slate-800 text-center">Preparing your results</p>
      <p className="mt-3 text-sm md:text-base text-slate-600 text-center max-w-md transition-opacity duration-300" role="status" aria-live="polite">
        {MESSAGES[msgIdx]}
      </p>
    </div>
  );
}
