export { handleWithAiAgent, GRACEFUL_FALLBACK, HANDOFF_REPLIES, HANDOFF_INBOX_REASON } from '@/lib/whatsapp/aiAgent/agentResponder';
export type { AiAgentHandleResult, HandoffReason } from '@/lib/whatsapp/aiAgent/agentResponder';
export { isAiAgentEnabled, isAiAgentAllowedPhone, getAgentProvider } from '@/lib/whatsapp/aiAgent/provider';
export { PRE_RELEASE_STILL_REVIEWING_REPLY } from '@/lib/whatsapp/aiAgent/contextBuilder';
export { UVERAA_KNOWLEDGE, KNOWLEDGE_KEYS, renderKnowledgeBase } from '@/lib/whatsapp/aiAgent/knowledge';
