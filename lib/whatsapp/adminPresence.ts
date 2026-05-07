type PresenceRecord = {
    expiresAt: number;
};

type PresenceStore = {
    byConversationId: Map<string, PresenceRecord>;
};

const globalStore = globalThis as typeof globalThis & { __whatsAppAdminPresence?: PresenceStore };

function getStore(): PresenceStore {
    if (!globalStore.__whatsAppAdminPresence) {
        globalStore.__whatsAppAdminPresence = {
            byConversationId: new Map<string, PresenceRecord>(),
        };
    }
    return globalStore.__whatsAppAdminPresence;
}

function cleanupExpired() {
    const now = Date.now();
    const store = getStore();
    for (const [conversationId, record] of store.byConversationId.entries()) {
        if (record.expiresAt <= now) {
            store.byConversationId.delete(conversationId);
        }
    }
}

export function markAdminChatActive(conversationId: string, ttlMs = 20000) {
    cleanupExpired();
    getStore().byConversationId.set(conversationId, {
        expiresAt: Date.now() + ttlMs,
    });
}

export function markAdminChatInactive(conversationId: string) {
    cleanupExpired();
    getStore().byConversationId.delete(conversationId);
}

export function isAutomationPausedForConversation(conversationId: string): boolean {
    cleanupExpired();
    const record = getStore().byConversationId.get(conversationId);
    return Boolean(record && record.expiresAt > Date.now());
}
