import type { OpenAiFileType } from '@prisma/client';

export const ANTHROPIC_FILES_URL = 'https://api.anthropic.com/v1/files';
export const ANTHROPIC_VERSION = '2023-06-01';
export const ANTHROPIC_FILES_BETA = 'files-api-2025-04-14';

export const ANTHROPIC_ENV_FILE_MAP: Array<{
  envKey: string;
  fileType: OpenAiFileType;
  filename: string;
}> = [
  { envKey: 'ANTHROPIC_DOCTOR_REPORT_SKILL_FILE_ID', fileType: 'DOCTOR_REPORT_SKILL', filename: 'UVERAA_DOCTOR_REPORT_SKILL.md' },
  { envKey: 'ANTHROPIC_IPD_SKILL_FILE_ID', fileType: 'IPD_REPORT_SKILL', filename: 'UVERAA_IPD_REPORT_SKILL.md' },
  { envKey: 'ANTHROPIC_REPORTING_GOVERNANCE_FILE_ID', fileType: 'REPORTING_GOVERNANCE', filename: 'UVERAA_-_REPORTING_GOVERNANCE_V1_1.docx' },
  { envKey: 'ANTHROPIC_MASTER_QUESTIONNAIRE_FILE_ID', fileType: 'MASTER_QUESTIONNAIRE', filename: 'UVERAA_MASTER_QUESTIONNAIRE_V2.docx' },
  { envKey: 'ANTHROPIC_SKU_MASTER_FILE_ID', fileType: 'SKU_MASTER_LIST', filename: 'Uveraa_SKU_Master_List.xlsx' },
  { envKey: 'ANTHROPIC_DIETARY_RULEBOOK_FILE_ID', fileType: 'DIETARY_RULEBOOK', filename: 'UVERAA_-_DIETARY_RULEBOOK_V1_1.docx' },
  { envKey: 'ANTHROPIC_PRICING_RULEBOOK_FILE_ID', fileType: 'PRICING_RULEBOOK', filename: 'UVERAA_PRICING_RULEBOOK_V11.docx' },
  { envKey: 'ANTHROPIC_CLINICAL_RULEBOOK_FILE_ID', fileType: 'CLINICAL_RULEBOOK', filename: 'UVERAA_CLINICAL_RULEBOOK_V1_2.docx' },
  { envKey: 'ANTHROPIC_LAB_RULEBOOK_FILE_ID', fileType: 'LAB_RULEBOOK', filename: 'UVERAA LAB INTERPRETATION & NORMALIZATION RULEBOOK.docx' },
  { envKey: 'ANTHROPIC_BSE_FILE_ID', fileType: 'BODY_SCORE_ENGINE', filename: 'UVERAA_-_BODY_SCORE_ENGINE_V1_1.docx' },
  { envKey: 'ANTHROPIC_QSM_FILE_ID', fileType: 'QUESTIONNAIRE_SCORING_MAP', filename: 'UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.docx' },
  { envKey: 'ANTHROPIC_WHATSAPP_RULEBOOK_FILE_ID', fileType: 'WHATSAPP_SALES_RULEBOOK', filename: 'UVERAA_WHATSAPP_CONVERSATIONAL_AI_RULEBOOK.md' },
];

export function getEnvAnthropicFileId(fileType: OpenAiFileType): string | null {
  const entry = ANTHROPIC_ENV_FILE_MAP.find((e) => e.fileType === fileType);
  if (!entry) return null;
  const id = process.env[entry.envKey];
  return id?.trim() || null;
}

export function inferAnthropicFileType(filename: string): OpenAiFileType | null {
  const n = filename.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  if (n.includes('QUESTIONNAIRE_SCORING_MAP')) return 'QUESTIONNAIRE_SCORING_MAP';
  if (n.includes('BODY_SCORE_ENGINE')) return 'BODY_SCORE_ENGINE';
  if (n.includes('LAB_INTERPRETATION') && n.includes('NORMALIZATION')) return 'LAB_RULEBOOK';
  if (n.includes('LAB_RULEBOOK')) return 'LAB_RULEBOOK';
  if (n.includes('CLINICAL_RULEBOOK')) return 'CLINICAL_RULEBOOK';
  if (n.includes('PRICING_RULEBOOK')) return 'PRICING_RULEBOOK';
  if (n.includes('DIETARY_RULEBOOK')) return 'DIETARY_RULEBOOK';
  if (n.includes('SKU_MASTER') && n.includes('LIST')) return 'SKU_MASTER_LIST';
  if (n.includes('MASTER_QUESTIONNAIRE')) return 'MASTER_QUESTIONNAIRE';
  if (n.includes('REPORTING_GOVERNANCE')) return 'REPORTING_GOVERNANCE';
  if (n.includes('IPD_REPORT_SKILL')) return 'IPD_REPORT_SKILL';
  if (n.includes('DOCTOR_REPORT_SKILL')) return 'DOCTOR_REPORT_SKILL';
  if (n.includes('WHATSAPP') && (n.includes('CONVERSATIONAL') || n.includes('RULEBOOK'))) return 'WHATSAPP_SALES_RULEBOOK';
  return null;
}
