export interface ParsedBookingNotes {
    source: string | null;
    address: string | null;
    requestedDate: string | null;
    requestedTime: string | null;
}

/** Parse structured booking details from BloodReport.notes (WhatsApp / website). */
export function parseBookingNotes(notes: string | null | undefined): ParsedBookingNotes {
    if (!notes?.trim()) {
        return { source: null, address: null, requestedDate: null, requestedTime: null };
    }

    const lines = notes.split('\n').map((l) => l.trim()).filter(Boolean);
    const source = lines[0]?.endsWith('booking') ? lines[0] : null;

    const readField = (prefix: string) => {
        const line = lines.find((l) => l.toLowerCase().startsWith(prefix.toLowerCase()));
        return line ? line.slice(prefix.length).trim() || null : null;
    };

    return {
        source,
        address: readField('Address:'),
        requestedDate: readField('Requested date:'),
        requestedTime: readField('Requested time:'),
    };
}
