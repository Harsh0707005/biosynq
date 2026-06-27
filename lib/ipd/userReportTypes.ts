export interface DomainScores {
  energy: number;
  nutrient: number;
  sleep: number;
  metabolic: number;
  gut: number;
  inflammation: number;
}

export interface BloodObservation {
  variant: 'a' | 'b' | 'c' | 'd'; // a=grey, b=rose, c=amber, d=parch
  icon: string;
  title: string;
  body: string; // HTML allowed (strong, em, br)
  isFull?: boolean; // spans full width
}

export interface FocusArea {
  icon: string;
  variant: 'fp-a' | 'fp-b' | 'fp-c' | 'fp-d';
  title: string;
  body: string;
  isFull?: boolean;
}

export interface SupplementRow {
  name: string;
  sub: string;
  why: string;
  benefit: string;
}

export interface OptionalAddon {
  name: string;
  sub: string;
  why: string;
  pricePerMonth: number;
}

export interface DietaryRow {
  icon: string;
  label: string;
  value: string;
  isReduce?: boolean;
}

export interface ImprovementPhase {
  phase: string; // "Phase 1"
  when: string;  // "Weeks 1–2 (Adjustment)"
  items: string[];
}

export interface InteractionCheckItem {
  isWarning: boolean;
  text: string;
}

export interface UserReportAiData {
  city: string;
  scoreVerdict: string;
  suppressors: string[]; // 2-3 items pulling score down
  domainScores: DomainScores;
  bloodObservations: BloodObservation[];
  focusAreas: FocusArea[];
  supplements: SupplementRow[];
  optionalAddons: OptionalAddon[];
  // Dietary section
  proteinTarget: number;
  weightKg: number;
  proteinRationale: string;
  dietaryRows: DietaryRow[];
  timingNotes: string[]; // "→ Take Vitamin D with fat..."
  // Interactions
  interactionTitle: string;
  interactionText: string;
  interactionChecklist: InteractionCheckItem[];
  // Improvement outlook (3 phases)
  improvementPhases: ImprovementPhase[];
  // Month 2 & 3 adaptation
  month2Title: string;
  month2Text: string;
  month2Footnote: string;
  month3Title: string;
  month3Text: string;
  month3Footnote: string;
  // Doctor
  doctorNote: string; // quoted note from doctor
  // Pricing (optional – may be absent)
  uveraaMRP?: number;
  marketMRP?: number;
}
