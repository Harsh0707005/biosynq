/**
 * Stored JSON on UserAssessment.preliminaryLlmPack — short + detailed preliminary LLM copy.
 * Used to avoid re-calling OpenAI when revisiting the deficiency report.
 */

export type PreliminaryLlmPackStored = {
  short?: {
    overallSummary?: string;
    deficiencyExplanations?: Array<{
      name: string;
      explanation?: string;
      severity?: string;
    }>;
  };
  detailed?: {
    overallSummaryDetailed?: string;
    deficiencyDetailedExplanations?: Array<{
      name: string;
      detailedExplanation: string;
    }>;
  };
};

export type DeficiencyForUI = {
  name: string;
  severity: 'low' | 'moderate' | 'high';
  description: string;
  explanation?: string;
};

/** Normalize clinical/assessment deficiency JSON into UI rows (same shape as funnel deficiency report). */
export function normalizeDeficienciesInput(input: unknown): DeficiencyForUI[] {
  if (!Array.isArray(input)) return [];

  if (input.every((x) => typeof x === 'string')) {
    return (input as string[])
      .map((name) => name?.trim())
      .filter(Boolean)
      .map((name) => ({
        name,
        severity: 'moderate' as const,
        description: 'Based on your questionnaire patterns, this is a likely deficiency signal.',
      }));
  }

  return (input as Array<Record<string, unknown>>)
    .map((d) => {
      const name = typeof d?.name === 'string' ? d.name.trim() : '';
      if (!name) return null;
      const severityRaw =
        d?.severity === 'high' || d?.severity === 'moderate' || d?.severity === 'low'
          ? d.severity
          : 'moderate';
      const description =
        typeof d?.description === 'string' && d.description.trim()
          ? d.description.trim()
          : 'Based on your questionnaire patterns, this is a likely deficiency signal.';
      return { name, severity: severityRaw, description };
    })
    .filter(Boolean) as DeficiencyForUI[];
}

/** True when cached data is enough to render without calling explain APIs again */
export function preliminaryPackIsComplete(
  pack: unknown,
  deficiencyCount: number,
): pack is PreliminaryLlmPackStored {
  if (!pack || typeof pack !== 'object') return false;
  const p = pack as PreliminaryLlmPackStored;
  const short = p.short;
  if (!short || typeof short !== 'object') return false;
  const hasShort =
    typeof short.overallSummary === 'string' ||
    Array.isArray(short.deficiencyExplanations);
  if (!hasShort) return false;
  if (deficiencyCount > 0) {
    const d = p.detailed;
    if (!d || typeof d !== 'object') return false;
    return (
      typeof d.overallSummaryDetailed === 'string' ||
      (Array.isArray(d.deficiencyDetailedExplanations) &&
        d.deficiencyDetailedExplanations.length > 0)
    );
  }
  return true;
}

export function applyPreliminaryPack(
  normalized: DeficiencyForUI[],
  pack: PreliminaryLlmPackStored,
): {
  deficiencies: DeficiencyForUI[];
  overallSummary?: string;
  detailPack: { overall?: string; byName: Record<string, string> };
} {
  const short = pack.short ?? {};
  const explanationMap = new Map<string, string>();
  for (const item of short.deficiencyExplanations ?? []) {
    if (item.name && item.explanation) {
      explanationMap.set(item.name, item.explanation);
    }
  }
  const deficiencies = normalized.map((d) => ({
    ...d,
    explanation: explanationMap.get(d.name) || d.explanation,
  }));

  const byName: Record<string, string> = {};
  if (pack.detailed?.deficiencyDetailedExplanations) {
    for (const x of pack.detailed.deficiencyDetailedExplanations) {
      if (x.name && x.detailedExplanation) {
        byName[x.name] = x.detailedExplanation;
      }
    }
  }

  return {
    deficiencies,
    overallSummary: short.overallSummary,
    detailPack: {
      overall: pack.detailed?.overallSummaryDetailed,
      byName,
    },
  };
}

/**
 * Uses DB-cached preliminary LLM when complete; otherwise runs explain APIs
 * (only the missing segment when short is cached but detailed is not).
 */
export async function resolvePreliminaryDeficiencyUi(
  normalized: DeficiencyForUI[],
  preliminaryLlmPack: unknown,
  fetchShortExplanations: (
    n: DeficiencyForUI[],
  ) => Promise<{ deficiencies: DeficiencyForUI[]; overallSummary?: string }>,
  fetchDetailedPack: () => Promise<{ overall?: string; byName: Record<string, string> }>,
): Promise<{
  deficiencies: DeficiencyForUI[];
  overallSummary?: string;
  detailPack: { overall?: string; byName: Record<string, string> };
}> {
  const deficiencyCount = normalized.length;

  if (preliminaryPackIsComplete(preliminaryLlmPack, deficiencyCount)) {
    return applyPreliminaryPack(normalized, preliminaryLlmPack as PreliminaryLlmPackStored);
  }

  const p = preliminaryLlmPack as PreliminaryLlmPackStored | null | undefined;
  if (p?.short && deficiencyCount > 0 && !p.detailed) {
    const resp = await fetch('/api/assessment/explain-detailed', { method: 'POST' });
    if (!resp.ok) {
      return applyPreliminaryPack(normalized, p);
    }
    const data = await resp.json();
    const merged: PreliminaryLlmPackStored = {
      ...p,
      detailed: {
        overallSummaryDetailed: data.overallSummaryDetailed,
        deficiencyDetailedExplanations: Array.isArray(data.deficiencyDetailedExplanations)
          ? data.deficiencyDetailedExplanations
          : [],
      },
    };
    return applyPreliminaryPack(normalized, merged);
  }

  // Sequential: both routes merge JSON on the same row; parallel requests can race and drop one branch
  const short = await fetchShortExplanations(normalized);
  const d =
    deficiencyCount > 0
      ? await fetchDetailedPack().catch((e) => {
          console.error(e);
          return { overall: '', byName: {} };
        })
      : { overall: '', byName: {} };

  return {
    deficiencies: short.deficiencies,
    overallSummary: short.overallSummary,
    detailPack: { overall: d.overall, byName: d.byName },
  };
}
