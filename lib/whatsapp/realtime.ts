import { EventEmitter } from 'events';

export type WhatsAppRealtimeEvent = {
    type: 'message.logged';
    conversationId: string;
    at: string;
};

type RealtimeBus = {
    emitter: EventEmitter;
};

const globalBus = globalThis as typeof globalThis & { __whatsAppRealtimeBus?: RealtimeBus };

function getBus(): RealtimeBus {
    if (!globalBus.__whatsAppRealtimeBus) {
        const emitter = new EventEmitter();
        emitter.setMaxListeners(100);
        globalBus.__whatsAppRealtimeBus = { emitter };
    }
    return globalBus.__whatsAppRealtimeBus;
}

export function publishWhatsAppEvent(event: WhatsAppRealtimeEvent) {
    getBus().emitter.emit('whatsapp-event', event);
}

export function subscribeWhatsAppEvents(listener: (event: WhatsAppRealtimeEvent) => void) {
    const bus = getBus();
    bus.emitter.on('whatsapp-event', listener);
    return () => bus.emitter.off('whatsapp-event', listener);
}
