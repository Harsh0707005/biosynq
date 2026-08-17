import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { BoxInsertData, BoxInsertRow } from '@/lib/ops/boxInsertData';

/** A5 — matches warehouse box insert template (~420 × 595.5 pt) */
export const BOX_INSERT_PAGE_SIZE: [number, number] = [420, 595.92];

const BG = '#fbf9f4';
const INK = '#111111';
const INK_MID = '#444444';
const INK_MUTED = '#555555';
const INK_LIGHT = '#888888';
const INK_LABEL = '#999999';
const INK_FAINT = '#bababa';
const ORANGE = '#ff4800';
const RULE = '#dddddd';
const PANEL_BG = '#f4f4f4';

const styles = StyleSheet.create({
    page: {
        paddingTop: 28,
        paddingBottom: 24,
        paddingHorizontal: 25.5,
        fontFamily: 'Helvetica',
        fontSize: 8,
        color: INK,
        backgroundColor: BG,
    },
    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 18,
    },
    brand: {
        fontSize: 20,
        fontFamily: 'Times-Roman',
        color: INK,
        letterSpacing: 0.5,
    },
    kitBadge: {
        fontSize: 6.5,
        fontFamily: 'Courier',
        color: INK_FAINT,
        letterSpacing: 0.4,
        marginTop: 8,
    },
    title: {
        fontSize: 15,
        fontFamily: 'Times-Bold',
        color: INK,
        marginBottom: 6,
    },
    subtitle: {
        fontSize: 8,
        color: INK_MUTED,
        lineHeight: 1.35,
        marginBottom: 14,
        maxWidth: 370,
    },
    patientBox: {
        backgroundColor: PANEL_BG,
        borderRadius: 8,
        paddingTop: 10,
        paddingBottom: 12,
        paddingHorizontal: 12,
        marginBottom: 16,
    },
    patientRow: {
        flexDirection: 'row',
    },
    patientCell: {
        flex: 1,
    },
    patientCellRight: {
        flex: 1,
        paddingLeft: 12,
    },
    fieldLabel: {
        fontSize: 7,
        fontFamily: 'Courier',
        color: INK_LIGHT,
        letterSpacing: 0.3,
        marginBottom: 4,
    },
    fieldValue: {
        fontSize: 10,
        fontWeight: 'bold',
        color: INK,
        borderBottomWidth: 0.75,
        borderBottomColor: INK_FAINT,
        paddingBottom: 3,
        minHeight: 14,
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        marginTop: 4,
    },
    badgeMorning: {
        width: 14,
        height: 14,
        backgroundColor: ORANGE,
        borderRadius: 2,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 6,
    },
    badgeEvening: {
        width: 14,
        height: 14,
        backgroundColor: INK,
        borderRadius: 2,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 6,
    },
    badgeIcon: {
        fontSize: 7,
        color: '#ffffff',
    },
    sectionTitle: {
        fontSize: 9,
        fontWeight: 'bold',
        color: INK,
        letterSpacing: 0.5,
    },
    table: {
        marginBottom: 14,
        borderTopWidth: 0.75,
        borderTopColor: INK,
    },
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: PANEL_BG,
        paddingVertical: 5,
        paddingHorizontal: 4,
        borderBottomWidth: 0.75,
        borderBottomColor: INK,
    },
    tableHeaderText: {
        fontSize: 6,
        fontFamily: 'Courier',
        color: INK_LABEL,
        letterSpacing: 0.4,
    },
    tableRow: {
        flexDirection: 'row',
        paddingVertical: 5,
        paddingHorizontal: 4,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
        minHeight: 18,
    },
    colSupplement: { flex: 1.05, paddingRight: 8 },
    colFrequency: { flex: 0.95 },
    cellSupplement: {
        fontSize: 7.3,
        fontWeight: 'bold',
        color: INK,
    },
    cellSupplementCompact: {
        fontSize: 6.5,
        fontWeight: 'bold',
        color: INK,
    },
    cellFrequency: {
        fontSize: 7.3,
        color: INK_MID,
    },
    cellFrequencyCompact: {
        fontSize: 6.5,
        color: INK_MID,
    },
    tableRowCompact: {
        flexDirection: 'row',
        paddingVertical: 3.5,
        paddingHorizontal: 4,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
        minHeight: 14,
    },
    emptyRow: {
        paddingVertical: 6,
        paddingHorizontal: 4,
        borderBottomWidth: 0.75,
        borderBottomColor: RULE,
    },
    emptyText: {
        fontSize: 7.3,
        color: INK_FAINT,
        fontStyle: 'italic',
    },
    footerRule: {
        borderTopWidth: 0.75,
        borderTopColor: RULE,
        marginTop: 'auto',
        paddingTop: 10,
    },
    footerText: {
        fontSize: 6.6,
        color: INK_LIGHT,
        lineHeight: 1.45,
    },
    colorBar: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 7.5,
        flexDirection: 'row',
    },
    colorBarOrange: { flex: 1, backgroundColor: ORANGE },
    colorBarBlack: { flex: 1, backgroundColor: INK },
    colorBarGray: { flex: 1, backgroundColor: '#b9b9b9' },
});

function InsertTable({
    rows,
    compact,
}: {
    rows: BoxInsertRow[];
    compact?: boolean;
}) {
    return (
        <View style={styles.table}>
            <View style={styles.tableHeader}>
                <Text style={[styles.tableHeaderText, styles.colSupplement]}>SUPPLEMENT</Text>
                <Text style={[styles.tableHeaderText, styles.colFrequency]}>FREQUENCY</Text>
            </View>
            {rows.length === 0 ? (
                <View style={styles.emptyRow}>
                    <Text style={styles.emptyText}>No supplements in this pouch</Text>
                </View>
            ) : (
                rows.map((row, i) => (
                    <View key={`${row.supplement}-${i}`} style={compact ? styles.tableRowCompact : styles.tableRow}>
                        <Text style={[compact ? styles.cellSupplementCompact : styles.cellSupplement, styles.colSupplement]}>
                            {row.supplement}
                        </Text>
                        <Text style={[compact ? styles.cellFrequencyCompact : styles.cellFrequency, styles.colFrequency]}>
                            {row.frequency}
                        </Text>
                    </View>
                ))
            )}
        </View>
    );
}

export function BoxInsertDocument({ data }: { data: BoxInsertData }) {
    const totalRows = data.morningRows.length + data.eveningRows.length;
    const compact = totalRows > 8;

    return (
        <Document>
            <Page size={BOX_INSERT_PAGE_SIZE} style={styles.page}>
                <View style={styles.topRow}>
                    <Text style={styles.brand}>UVERAA</Text>
                    <Text style={styles.kitBadge}>PERSONALIZED 30-DAY KIT</Text>
                </View>

                <Text style={styles.title}>Your Daily Protocol</Text>
                <Text style={styles.subtitle}>
                    One pouch, twice a day — no remembering which pills to take. Follow this order for best absorption.
                </Text>

                <View style={styles.patientBox}>
                    <View style={styles.patientRow}>
                        <View style={styles.patientCell}>
                            <Text style={styles.fieldLabel}>NAME</Text>
                            <Text style={styles.fieldValue}>{data.patientName}</Text>
                        </View>
                        <View style={styles.patientCellRight}>
                            <Text style={styles.fieldLabel}>MONTH</Text>
                            <Text style={styles.fieldValue}>{data.planMonth}</Text>
                        </View>
                    </View>
                </View>

                <View style={styles.sectionHeader}>
                    <View style={styles.badgeMorning}>
                        <Text style={styles.badgeIcon}>☀</Text>
                    </View>
                    <Text style={styles.sectionTitle}>MORNING</Text>
                </View>
                <InsertTable rows={data.morningRows} compact={compact} />

                <View style={styles.sectionHeader}>
                    <View style={styles.badgeEvening}>
                        <Text style={styles.badgeIcon}>☾</Text>
                    </View>
                    <Text style={styles.sectionTitle}>EVENING</Text>
                </View>
                <InsertTable rows={data.eveningRows} compact={compact} />

                <View style={styles.footerRule}>
                    <Text style={styles.footerText}>
                        Take supplements around the same time daily for best results. If you miss a dose, take it as soon as you remember — don't double up. Questions about timing or interactions? Message our clinical team on WhatsApp.
                    </Text>
                </View>

                <View style={styles.colorBar}>
                    <View style={styles.colorBarOrange} />
                    <View style={styles.colorBarBlack} />
                    <View style={styles.colorBarGray} />
                </View>
            </Page>
        </Document>
    );
}
