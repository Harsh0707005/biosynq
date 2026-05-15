/**
 * JSON Schemas for Claude structured outputs (output_config.format.json_schema).
 * Must use additionalProperties: false on objects where required by constrained decoding.
 *
 * Anthropic only allows array minItems/maxItems of 0 or 1 (not exact counts like 4 or 9).
 * Section counts are enforced in code after parsing — see generateIPDClaude.ts.
 */

const ipdSectionItem = {
  type: 'object',
  properties: {
    sectionNumber: { type: 'integer' },
    title: { type: 'string' },
    content: { type: 'string' },
    sealedInternalBlock: { type: 'string' },
  },
  required: ['sectionNumber', 'title', 'content'],
  additionalProperties: false,
} as const;

const ipdMetadata = {
  type: 'object',
  properties: {
    patientId: { type: 'string' },
    ipdVersion: { type: 'string' },
    generatedAt: { type: 'string' },
    rulebookVersions: {
      type: 'object',
      properties: {
        qsm: { type: 'string' },
        bse: { type: 'string' },
        clinicalRB: { type: 'string' },
        labRB: { type: 'string' },
        dietaryRB: { type: 'string' },
      },
      required: ['qsm', 'bse', 'clinicalRB', 'labRB', 'dietaryRB'],
      additionalProperties: false,
    },
    activeModes: {
      type: 'array',
      items: { type: 'string' },
    },
    escalationMode: { type: 'boolean' },
    stackCount: { type: 'integer' },
    finalMRP: {
      anyOf: [{ type: 'number' }, { type: 'null' }],
    },
  },
  required: [
    'patientId',
    'ipdVersion',
    'generatedAt',
    'rulebookVersions',
    'activeModes',
    'escalationMode',
    'stackCount',
    'finalMRP',
  ],
  additionalProperties: false,
} as const;

/** Batch A: sections 01–04 + metadata */
export const IPD_CLAUDE_SCHEMA_BATCH_A = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: ipdSectionItem,
    },
    metadata: ipdMetadata,
  },
  required: ['sections', 'metadata'],
  additionalProperties: false,
} as const;

/** Batch B: sections 05, 06, 08, 09 */
export const IPD_CLAUDE_SCHEMA_BATCH_B = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: ipdSectionItem,
    },
  },
  required: ['sections'],
  additionalProperties: false,
} as const;

/** Batch C: sections 07, 10–17 */
export const IPD_CLAUDE_SCHEMA_BATCH_C = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: ipdSectionItem,
    },
  },
  required: ['sections'],
  additionalProperties: false,
} as const;
