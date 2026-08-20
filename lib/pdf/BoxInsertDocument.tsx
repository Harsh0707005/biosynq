import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import type {
    BoxInsertData,
    BoxInsertScheduleSlot,
    BoxInsertSupplementItem,
} from '@/lib/ops/boxInsertData';
import {
    BG,
    BOX_INSERT_PAGE_SIZE,
    DECO_CIRCLE,
    FOREST,
    GOLD,
    INK,
    INK_FAINT,
    INK_LIGHT,
    INK_MID,
    INK_MUTED,
    ORANGE,
    RULE,
    SLOT_COL_HDR,
    UVERAA_LOGO_PATH,
    ensureBoxInsertFonts,
    formatIndex,
    pillDotHex,
    shared,
} from '@/lib/pdf/boxInsertStyles';

ensureBoxInsertFonts();

const styles = StyleSheet.create({
    goldTopRule: {
        position: 'absolute',
        top: 18,
        left: 42,
        right: 42,
        height: 1.5,
        backgroundColor: GOLD,
    },
    decoCircleL: {
        position: 'absolute',
        top: 90,
        left: -30,
        width: 120,
        height: 120,
        borderRadius: 60,
        backgroundColor: DECO_CIRCLE,
        opacity: 0.55,
    },
    decoCircleR: {
        position: 'absolute',
        top: 40,
        right: -20,
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: DECO_CIRCLE,
        opacity: 0.45,
    },
    coverBody: {
        alignItems: 'center',
        marginTop: 24,
    },
    tagline: {
        fontSize: 7,
        fontWeight: 500,
        color: ORANGE,
        letterSpacing: 1.2,
        textTransform: 'uppercase',
        marginBottom: 16,
        textAlign: 'center',
    },
    logoLg: {
        width: 36,
        height: 36,
        marginBottom: 4,
    },
    brandRowLg: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    brandWordLg: {
        fontSize: 24,
        color: INK,
        letterSpacing: 0.3,
    },
    coverTitle: {
        fontFamily: 'Playfair',
        fontSize: 14,
        color: INK_MID,
        textAlign: 'center',
        marginBottom: 10,
    },
    goldDivider: {
        width: 48,
        height: 2,
        backgroundColor: GOLD,
        marginBottom: 18,
    },
    preparedLabel: {
        fontSize: 7,
        fontWeight: 500,
        color: GOLD,
        letterSpacing: 1,
        textTransform: 'uppercase',
        marginBottom: 6,
    },
    customerName: {
        fontFamily: 'Playfair',
        fontSize: 26,
        fontWeight: 700,
        color: FOREST,
        marginBottom: 16,
        textAlign: 'center',
    },
    orderRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 48,
        marginBottom: 18,
    },
    orderCell: {
        alignItems: 'center',
        minWidth: 120,
    },
    orderLabel: {
        fontSize: 7,
        fontWeight: 500,
        color: GOLD,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        marginBottom: 4,
    },
    orderValue: {
        fontSize: 10,
        fontWeight: 700,
        color: INK,
    },
    introBlock: {
        borderTopWidth: 0.75,
        borderBottomWidth: 0.75,
        borderColor: RULE,
        paddingVertical: 12,
        marginBottom: 18,
        maxWidth: 420,
    },
    introText: {
        fontSize: 8,
        color: INK_MUTED,
        lineHeight: 1.45,
        textAlign: 'center',
    },
    insideLabel: {
        fontSize: 7,
        fontWeight: 500,
        color: GOLD,
        letterSpacing: 1,
        textTransform: 'uppercase',
        marginBottom: 12,
        textAlign: 'center',
    },
    tocItem: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
        paddingVertical: 10,
        width: 380,
    },
    tocNum: {
        fontFamily: 'Playfair',
        fontSize: 18,
        fontWeight: 700,
        color: GOLD,
        width: 36,
    },
    tocTitle: {
        fontSize: 10,
        fontWeight: 700,
        color: INK,
        marginBottom: 2,
    },
    tocSub: {
        fontSize: 8,
        color: INK_MUTED,
    },
    sectionTitle: {
        fontFamily: 'Playfair',
        fontSize: 20,
        fontWeight: 700,
        color: FOREST,
        marginBottom: 6,
    },
    sectionSubtitle: {
        fontSize: 8,
        color: INK_MUTED,
        lineHeight: 1.35,
        marginBottom: 10,
        maxWidth: 460,
    },
    slotHeader: {
        backgroundColor: FOREST,
        paddingVertical: 5,
        paddingHorizontal: 8,
        marginBottom: 0,
    },
    slotHeaderText: {
        fontSize: 7.5,
        fontWeight: 700,
        color: '#ffffff',
        letterSpacing: 0.6,
    },
    tableColHeader: {
        flexDirection: 'row',
        backgroundColor: SLOT_COL_HDR,
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
    },
    colHeaderText: {
        fontSize: 6.5,
        fontWeight: 700,
        color: GOLD,
        letterSpacing: 0.5,
    },
    tableRow: {
        flexDirection: 'row',
        paddingVertical: 4,
        paddingHorizontal: 6,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
        alignItems: 'flex-start',
        minHeight: 24,
    },
    colIndex: { width: '8%' },
    colSupplement: { width: '34%' },
    colLookFor: { width: '34%' },
    colDosage: { width: '24%' },
    rowIndex: {
        fontSize: 9,
        fontWeight: 700,
        color: INK,
    },
    rowName: {
        fontSize: 8.5,
        fontWeight: 700,
        color: INK,
    },
    rowSupport: {
        fontSize: 6.5,
        color: ORANGE,
        marginTop: 1,
    },
    rowLookFor: {
        fontSize: 8,
        color: INK_MID,
    },
    rowDosage: {
        fontSize: 8,
        color: INK_MID,
    },
    slotBlock: {
        marginBottom: 6,
    },
    ingredientBlock: {
        marginBottom: 8,
        paddingBottom: 7,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
    },
    ingredientTop: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 4,
    },
    ingredientNum: {
        fontFamily: 'Playfair',
        fontSize: 20,
        fontWeight: 700,
        color: GOLD,
        width: 32,
    },
    ingredientNameCol: {
        flex: 1,
    },
    ingredientName: {
        fontFamily: 'Playfair',
        fontSize: 13,
        fontWeight: 700,
        color: FOREST,
    },
    ingredientSupport: {
        fontSize: 7,
        fontWeight: 700,
        color: ORANGE,
        letterSpacing: 0.4,
        marginTop: 1,
    },
    ingredientText: {
        fontSize: 8,
        color: INK_MID,
        lineHeight: 1.4,
        marginLeft: 32,
        marginBottom: 6,
    },
    ingredientMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: 32,
        gap: 8,
    },
    pillDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        borderWidth: 0.75,
        borderColor: INK_FAINT,
    },
    metaLookFor: {
        fontSize: 7.5,
        color: INK_MUTED,
    },
    metaTiming: {
        fontSize: 7.5,
        fontWeight: 700,
        color: ORANGE,
    },
    metaDaily: {
        fontSize: 7.5,
        color: INK_MUTED,
    },
    goodToKnowTitle: {
        fontFamily: 'Playfair',
        fontSize: 20,
        fontWeight: 700,
        color: FOREST,
        marginBottom: 12,
        marginTop: 4,
    },
    advisoryHeaderGreen: {
        backgroundColor: FOREST,
        paddingVertical: 5,
        paddingHorizontal: 8,
    },
    advisoryHeaderOrange: {
        backgroundColor: ORANGE,
        paddingVertical: 5,
        paddingHorizontal: 8,
    },
    advisoryHeaderText: {
        fontSize: 7,
        fontWeight: 700,
        color: '#ffffff',
        letterSpacing: 0.5,
    },
    advisoryBodyGreen: {
        borderWidth: 0.75,
        borderColor: FOREST,
        borderTopWidth: 0,
        padding: 8,
        marginBottom: 10,
    },
    advisoryBodyOrange: {
        borderWidth: 0.75,
        borderColor: ORANGE,
        borderTopWidth: 0,
        padding: 8,
        marginBottom: 14,
    },
    advisoryText: {
        fontSize: 7.5,
        color: INK_MID,
        lineHeight: 1.45,
    },
    closingText: {
        fontFamily: 'Playfair',
        fontSize: 9,
        color: INK_MUTED,
        textAlign: 'center',
        lineHeight: 1.5,
        marginBottom: 8,
        paddingHorizontal: 30,
    },
    website: {
        fontSize: 9,
        fontWeight: 700,
        color: INK,
        textAlign: 'center',
        marginBottom: 20,
    },
});

function PageHeader() {
    return (
        <View style={shared.pageHeader}>
            <View style={shared.brandRow}>
                <Image src={UVERAA_LOGO_PATH} style={shared.logoSm} />
                <Text style={shared.brandWord}>uveraa</Text>
            </View>
            <Text style={shared.kitRef}>Your Kit · Reference Card</Text>
        </View>
    );
}

function PageFooter({ data }: { data: BoxInsertData }) {
    return (
        <View style={shared.footer} fixed>
            <Text style={shared.footerText}>
                {data.orderId} · {data.customerName}
            </Text>
            <Text style={shared.footerText}>Your biology. Your formula. Every month.</Text>
            <Text
                style={shared.footerText}
                render={({ pageNumber }) => `Page ${pageNumber}`}
            />
        </View>
    );
}

function PillDot({ colorLabel }: { colorLabel: string }) {
    const hex = pillDotHex(colorLabel);
    const isWhite = hex.toLowerCase() === '#ffffff';
    return (
        <View
            style={[
                styles.pillDot,
                { backgroundColor: hex },
                isWhite ? { borderColor: INK_FAINT, borderWidth: 0.75 } : { borderWidth: 0 },
            ]}
        />
    );
}

function ScheduleTable({ slot }: { slot: BoxInsertScheduleSlot }) {
    return (
        <View style={styles.slotBlock}>
            <View style={styles.slotHeader}>
                <Text style={styles.slotHeaderText}>{slot.slotLabel}</Text>
            </View>
            <View style={styles.tableColHeader}>
                <Text style={[styles.colHeaderText, styles.colIndex]}>#</Text>
                <Text style={[styles.colHeaderText, styles.colSupplement]}>SUPPLEMENT</Text>
                <Text style={[styles.colHeaderText, styles.colLookFor]}>LOOK FOR</Text>
                <Text style={[styles.colHeaderText, styles.colDosage]}>DOSAGE</Text>
            </View>
            {slot.rows.map((row) => (
                <View key={`${slot.slotLabel}-${row.index}`} style={styles.tableRow}>
                    <Text style={[styles.rowIndex, styles.colIndex]}>{row.index}</Text>
                    <View style={styles.colSupplement}>
                        <Text style={styles.rowName}>{row.name}</Text>
                        {row.supportLabel ? (
                            <Text style={styles.rowSupport}>{row.supportLabel}</Text>
                        ) : null}
                    </View>
                    <Text style={[styles.rowLookFor, styles.colLookFor]}>{row.lookFor}</Text>
                    <Text style={[styles.rowDosage, styles.colDosage]}>{row.dosage}</Text>
                </View>
            ))}
        </View>
    );
}

function IngredientBlock({ item }: { item: BoxInsertSupplementItem }) {
    const lookForOnly = item.pillColor && item.pillType
        ? `${item.pillColor} ${item.pillType}`
        : item.lookFor.replace(' · ', ' ');

    return (
        <View style={styles.ingredientBlock}>
            <View style={styles.ingredientTop}>
                <Text style={styles.ingredientNum}>{formatIndex(item.index)}</Text>
                <View style={styles.ingredientNameCol}>
                    <Text style={styles.ingredientName}>{item.name}</Text>
                    {item.supportLabelUpper ? (
                        <Text style={styles.ingredientSupport}>{item.supportLabelUpper}</Text>
                    ) : null}
                </View>
            </View>
            <Text style={styles.ingredientText}>{item.ingredients}</Text>
            <View style={styles.ingredientMeta}>
                <PillDot colorLabel={item.pillColor} />
                <Text style={styles.metaLookFor}>{lookForOnly}</Text>
                <Text style={styles.metaTiming}>{item.timingLabel}</Text>
                <Text style={styles.metaDaily}>{item.dosage}</Text>
            </View>
        </View>
    );
}

function GoodToKnowSection({ data }: { data: BoxInsertData }) {
    return (
        <>
            <Text style={styles.goodToKnowTitle}>Good To Know</Text>
            <View>
                <View style={styles.advisoryHeaderGreen}>
                    <Text style={styles.advisoryHeaderText}>ADDITIVES & EXCIPIENTS</Text>
                </View>
                <View style={styles.advisoryBodyGreen}>
                    <Text style={styles.advisoryText}>{data.additives}</Text>
                </View>
            </View>
            <View>
                <View style={styles.advisoryHeaderOrange}>
                    <Text style={styles.advisoryHeaderText}>ALLERGEN ADVISORY</Text>
                </View>
                <View style={styles.advisoryBodyOrange}>
                    <Text style={styles.advisoryText}>{data.allergenAdvisory}</Text>
                </View>
            </View>
            <Text style={styles.closingText}>
                Keep this card in your kit box for the full cycle. Your stack recalibrates every 30
                days — we&apos;ll send you an updated card with every renewal.
            </Text>
            <Text style={styles.website}>www.uveraa.com</Text>
        </>
    );
}

function supplementWord(count: number): string {
    return count === 1 ? 'supplement' : 'supplements';
}

function momentWord(count: number): string {
    return count === 1 ? 'moment' : 'moments';
}

function CoverPage({ data }: { data: BoxInsertData }) {
    const countLabel = `${data.supplementCount} ${supplementWord(data.supplementCount)}, ${data.scheduleSlotCount} ${momentWord(data.scheduleSlotCount)} in your day`;

    return (
        <Page size={BOX_INSERT_PAGE_SIZE} style={shared.page}>
            <View style={styles.goldTopRule} />
            <View style={styles.decoCircleL} />
            <View style={styles.decoCircleR} />
            <PageHeader />
            <View style={styles.coverBody}>
                <Text style={styles.tagline}>
                    PERSONALISED · BLOOD-TEST DRIVEN · RECALIBRATED MONTHLY
                </Text>
                <View style={styles.brandRowLg}>
                    <Image src={UVERAA_LOGO_PATH} style={styles.logoLg} />
                    <Text style={styles.brandWordLg}>uveraa</Text>
                </View>
                <Text style={styles.coverTitle}>Your Daily Supplement Kit — Reference Card</Text>
                <View style={styles.goldDivider} />
                <Text style={styles.preparedLabel}>PREPARED FOR</Text>
                <Text style={styles.customerName}>{data.customerName}</Text>
                <View style={styles.orderRow}>
                    <View style={styles.orderCell}>
                        <Text style={styles.orderLabel}>ORDER ID</Text>
                        <Text style={styles.orderValue}>{data.orderId}</Text>
                    </View>
                    <View style={styles.orderCell}>
                        <Text style={styles.orderLabel}>ORDER DATE</Text>
                        <Text style={styles.orderValue}>{data.orderDateLabel}</Text>
                    </View>
                </View>
                <View style={styles.introBlock}>
                    <Text style={styles.introText}>
                        This card ships inside your kit box. It lists everything in your current stack
                        — what each capsule looks like, when to take it, and what&apos;s inside — so
                        you never have to guess. Keep it with the box for the full 30 days.
                    </Text>
                </View>
                <Text style={styles.insideLabel}>INSIDE THIS CARD</Text>
                <View style={styles.tocItem}>
                    <Text style={styles.tocNum}>01</Text>
                    <View>
                        <Text style={styles.tocTitle}>Your Daily Schedule</Text>
                        <Text style={styles.tocSub}>{countLabel}</Text>
                    </View>
                </View>
                <View style={styles.tocItem}>
                    <Text style={styles.tocNum}>02</Text>
                    <View>
                        <Text style={styles.tocTitle}>What&apos;s Inside Each Capsule</Text>
                        <Text style={styles.tocSub}>
                            Full ingredient composition, item by item
                        </Text>
                    </View>
                </View>
                <View style={[styles.tocItem, { borderBottomWidth: 0 }]}>
                    <Text style={styles.tocNum}>03</Text>
                    <View>
                        <Text style={styles.tocTitle}>Good To Know</Text>
                        <Text style={styles.tocSub}>Additives & allergen advisory</Text>
                    </View>
                </View>
            </View>
            <PageFooter data={data} />
        </Page>
    );
}

function SchedulePage({ data }: { data: BoxInsertData }) {
    const countLabel = `${data.supplementCount} ${supplementWord(data.supplementCount)}, ${data.scheduleSlotCount} ${momentWord(data.scheduleSlotCount)} in your day`;

    return (
        <Page size={BOX_INSERT_PAGE_SIZE} style={shared.page}>
            <PageHeader />
            <Text style={styles.sectionTitle}>Your Daily Schedule</Text>
            <Text style={styles.sectionSubtitle}>
                {countLabel.charAt(0).toUpperCase() + countLabel.slice(1)}. Match the capsule
                colour below to what&apos;s in your sachet before you take it.
            </Text>
            {data.scheduleSlots.map((slot) => (
                <ScheduleTable key={slot.slotLabel} slot={slot} />
            ))}
            <PageFooter data={data} />
        </Page>
    );
}

function IngredientsPage({
    data,
    items,
    showIntro,
}: {
    data: BoxInsertData;
    items: BoxInsertSupplementItem[];
    showIntro?: boolean;
}) {
    return (
        <Page size={BOX_INSERT_PAGE_SIZE} style={shared.page}>
            <PageHeader />
            {showIntro ? (
                <>
                    <Text style={styles.sectionTitle}>What&apos;s Inside Each Capsule</Text>
                    <Text style={styles.sectionSubtitle}>
                        Full ingredient composition for every supplement in your kit, exactly as
                        sourced and manufactured.
                    </Text>
                </>
            ) : null}
            {items.map((item) => (
                <IngredientBlock key={item.index} item={item} />
            ))}
            <PageFooter data={data} />
        </Page>
    );
}

function ClosingPage({
    data,
    items,
}: {
    data: BoxInsertData;
    items: BoxInsertSupplementItem[];
}) {
    return (
        <Page size={BOX_INSERT_PAGE_SIZE} style={shared.page}>
            <PageHeader />
            {items.map((item) => (
                <IngredientBlock key={item.index} item={item} />
            ))}
            <GoodToKnowSection data={data} />
            <PageFooter data={data} />
        </Page>
    );
}

export function BoxInsertDocument({ data }: { data: BoxInsertData }) {
    const firstBatch = data.supplements.slice(0, 9);
    const restBatch = data.supplements.slice(9);

    return (
        <Document title="Uveraa — Supplement Kit Card" author="Uveraa">
            <CoverPage data={data} />
            <SchedulePage data={data} />
            <IngredientsPage data={data} items={firstBatch} showIntro />
            <ClosingPage data={data} items={restBatch} />
        </Document>
    );
}

/** @deprecated use BOX_INSERT_PAGE_SIZE from boxInsertStyles */
export { BOX_INSERT_PAGE_SIZE } from '@/lib/pdf/boxInsertStyles';
