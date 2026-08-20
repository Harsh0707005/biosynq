import path from 'path';
import { Font, StyleSheet } from '@react-pdf/renderer';

/** A4 — matches Supplement Kit Reference Card template */
export const BOX_INSERT_PAGE_SIZE: [number, number] = [595.28, 841.89];

export const UVERAA_LOGO_PATH = path.join(process.cwd(), 'public', 'uveraa-logo.png');

export const BG = '#fbf9f4';
export const FOREST = '#1a4a3a';
export const ORANGE = '#c4603a';
export const GOLD = '#b5893a';
export const INK = '#1e1e1e';
export const INK_MID = '#444444';
export const INK_MUTED = '#666666';
export const INK_LIGHT = '#999999';
export const INK_FAINT = '#bababa';
export const RULE = '#dddddd';
export const SLOT_COL_HDR = '#e8f2ee';
export const DECO_CIRCLE = '#efebe3';

const FONTS_DIR = path.join(process.cwd(), 'lib', 'pdf', 'fonts');

let fontsRegistered = false;

export function ensureBoxInsertFonts() {
    if (fontsRegistered) return;
    Font.register({
        family: 'DMSans',
        fonts: [
            { src: path.join(FONTS_DIR, 'DMSans-Regular.ttf'), fontWeight: 400 },
            { src: path.join(FONTS_DIR, 'DMSans-Medium.ttf'), fontWeight: 500 },
            { src: path.join(FONTS_DIR, 'DMSans-Bold.ttf'), fontWeight: 700 },
        ],
    });
    Font.register({
        family: 'Playfair',
        fonts: [
            { src: path.join(FONTS_DIR, 'PlayfairDisplay-Regular.woff'), fontWeight: 400 },
            { src: path.join(FONTS_DIR, 'PlayfairDisplay-Bold.woff'), fontWeight: 700 },
            { src: path.join(FONTS_DIR, 'PlayfairDisplay-Black.woff'), fontWeight: 900 },
        ],
    });
    fontsRegistered = true;
}

const PILL_COLOR_HEX: Record<string, string> = {
    White: '#ffffff',
    Brown: '#8b5a2b',
    Maroon: '#800020',
    Pink: '#e8a0bf',
    Green: '#4a7c59',
    Orange: '#e85d2a',
    Yellow: '#f4d03f',
    Blue: '#4a90d9',
    Red: '#c0392b',
    Black: '#1a1a18',
    Clear: '#f0f0ec',
    Grey: '#b9b9b9',
    Gray: '#b9b9b9',
};

export function pillDotHex(colorLabel: string): string {
    const key = colorLabel.trim();
    if (!key) return '#ffffff';
    for (const [name, hex] of Object.entries(PILL_COLOR_HEX)) {
        if (name.toLowerCase() === key.toLowerCase()) return hex;
    }
    return '#ffffff';
}

export function formatIndex(n: number): string {
    return String(n).padStart(2, '0');
}

export const shared = StyleSheet.create({
    page: {
        paddingTop: 28,
        paddingBottom: 36,
        paddingHorizontal: 42,
        fontFamily: 'DMSans',
        fontSize: 8.5,
        color: INK,
        backgroundColor: BG,
    },
    pageHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 18,
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    logoSm: {
        width: 16,
        height: 16,
        marginRight: 5,
    },
    brandWord: {
        fontSize: 11,
        color: INK,
        letterSpacing: 0.2,
    },
    kitRef: {
        fontSize: 7,
        color: INK_LIGHT,
        letterSpacing: 0.3,
    },
    footer: {
        position: 'absolute',
        left: 42,
        right: 42,
        bottom: 18,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderTopWidth: 0.75,
        borderTopColor: RULE,
        paddingTop: 8,
    },
    footerText: {
        fontSize: 6.5,
        color: INK_LIGHT,
    },
});
