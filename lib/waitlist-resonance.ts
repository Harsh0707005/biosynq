/** Allowed values for waitlist “what resonates” multi-select (stored as JSON string[]). */

export const RESONANCE_OPTION_VALUES = [
  "I take random supplements based on generic recommendations",
  "Supplements should be based on blood work and lifestyle — I fully agree",
  "Managing so many bottles through the day is tough — I can't stay consistent",
  "I don't know if my supplements are even working",
  "All of the above",
  "Just here out of curiosity",
  "Energy & focus",
  "Sleep & recovery",
  "Metabolic / weight",
  "Hair, skin & nails",
  "General wellness",
] as const;

export type ResonanceValue = (typeof RESONANCE_OPTION_VALUES)[number];

export const RESONANCE_OPTIONS: { value: string; label: string }[] = [
  { value: RESONANCE_OPTION_VALUES[0], label: "1. I take random supplements based on generic recommendations" },
  {
    value: RESONANCE_OPTION_VALUES[1],
    label: "2. Supplements should be based on blood work and lifestyle — I fully agree",
  },
  {
    value: RESONANCE_OPTION_VALUES[2],
    label: "3. Managing so many bottles through the day is tough — I can't stay consistent",
  },
  { value: RESONANCE_OPTION_VALUES[3], label: "4. I don't know if my supplements are even working" },
  { value: RESONANCE_OPTION_VALUES[4], label: "5. All of the above" },
  { value: RESONANCE_OPTION_VALUES[5], label: "6. Just here out of curiosity" },
];

const allowedSet = new Set<string>(RESONANCE_OPTION_VALUES);

export function isAllowedResonanceValue(v: unknown): v is string {
  return typeof v === "string" && allowedSet.has(v);
}

export function normalizeResonanceList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const item of raw) {
    if (!isAllowedResonanceValue(item)) return null;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

/** Display / CSV: human-readable line from stored JSON (array or legacy plain string). */
export function formatResonanceForDisplay(stored: unknown): string {
  if (Array.isArray(stored)) {
    return stored.filter((x) => typeof x === "string").join(" · ");
  }
  if (typeof stored === "string") return stored;
  return "";
}
