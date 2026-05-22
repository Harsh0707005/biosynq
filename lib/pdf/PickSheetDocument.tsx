import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { PickSheetData } from '@/lib/ops/pickSheetData';

const FOREST = '#1e4a30';
const INK = '#1a1a18';
const INK_MUTED = '#6b6b66';
const BORDER = '#d4d4ce';

const styles = StyleSheet.create({
    page: {
        paddingTop: 36,
        paddingBottom: 40,
        paddingHorizontal: 40,
        fontFamily: 'Helvetica',
        fontSize: 9,
        color: INK,
    },
    brand: {
        fontSize: 22,
        fontWeight: 'bold',
        letterSpacing: 4,
        color: FOREST,
        marginBottom: 2,
    },
    company: {
        fontSize: 8,
        color: INK_MUTED,
        marginBottom: 14,
    },
    docTitle: {
        fontSize: 11,
        fontWeight: 'bold',
        letterSpacing: 2,
        color: INK,
        marginBottom: 4,
    },
    orderId: {
        fontSize: 14,
        fontWeight: 'bold',
        fontFamily: 'Courier',
        marginBottom: 16,
        color: INK,
    },
    metaGrid: {
        flexDirection: 'row',
        marginBottom: 18,
        borderWidth: 1,
        borderColor: BORDER,
    },
    metaCell: {
        flex: 1,
        padding: 8,
        borderRightWidth: 1,
        borderRightColor: BORDER,
    },
    metaCellLast: {
        flex: 1,
        padding: 8,
    },
    metaLabel: {
        fontSize: 7,
        fontWeight: 'bold',
        letterSpacing: 1,
        color: INK_MUTED,
        marginBottom: 3,
    },
    metaValue: {
        fontSize: 10,
        fontWeight: 'bold',
        color: INK,
    },
    stepTitle: {
        fontSize: 9,
        fontWeight: 'bold',
        letterSpacing: 1.2,
        color: FOREST,
        marginBottom: 8,
        marginTop: 4,
    },
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: '#f4f4f0',
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: BORDER,
        paddingVertical: 5,
        paddingHorizontal: 6,
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: BORDER,
        paddingVertical: 5,
        paddingHorizontal: 6,
    },
    colSupplement: { flex: 3.2 },
    colForm: { flex: 1.2 },
    colQty: { flex: 0.6, textAlign: 'right' },
    headerText: {
        fontSize: 7,
        fontWeight: 'bold',
        letterSpacing: 0.8,
        color: INK_MUTED,
    },
    cellText: { fontSize: 9, color: INK },
    totalRow: {
        marginTop: 6,
        fontSize: 9,
        fontWeight: 'bold',
        color: INK,
    },
    slotBlock: {
        marginBottom: 10,
    },
    slotLabel: {
        fontSize: 8,
        fontWeight: 'bold',
        letterSpacing: 1,
        color: FOREST,
        marginBottom: 3,
    },
    slotLine: {
        fontSize: 9,
        color: INK,
        marginBottom: 2,
        paddingLeft: 4,
    },
    slotEmpty: {
        fontSize: 9,
        color: INK_MUTED,
        fontStyle: 'italic',
        paddingLeft: 4,
    },
    footer: {
        position: 'absolute',
        bottom: 28,
        left: 40,
        right: 40,
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderTopWidth: 1,
        borderTopColor: BORDER,
        paddingTop: 10,
    },
    footerField: {
        fontSize: 7,
        color: INK_MUTED,
        letterSpacing: 0.6,
    },
    pageNum: {
        position: 'absolute',
        bottom: 12,
        right: 40,
        fontSize: 7,
        color: INK_MUTED,
    },
});

export function PickSheetDocument({ data }: { data: PickSheetData }) {
    return (
        <Document>
            <Page size="A4" style={styles.page}>
                <Text style={styles.brand}>UVERAA</Text>
                <Text style={styles.company}>Virtu AI Ventures Pvt Ltd</Text>
                <Text style={styles.docTitle}>PICKING SHEET</Text>
                <Text style={styles.orderId}>{data.uvOrderId}</Text>

                <View style={styles.metaGrid}>
                    <View style={styles.metaCell}>
                        <Text style={styles.metaLabel}>CUSTOMER</Text>
                        <Text style={styles.metaValue}>{data.customerName}</Text>
                    </View>
                    <View style={styles.metaCell}>
                        <Text style={styles.metaLabel}>PLAN MONTH</Text>
                        <Text style={styles.metaValue}>{data.planMonth}</Text>
                    </View>
                    <View style={styles.metaCell}>
                        <Text style={styles.metaLabel}>PRINT DATE</Text>
                        <Text style={styles.metaValue}>{data.printDate}</Text>
                    </View>
                    <View style={styles.metaCellLast}>
                        <Text style={styles.metaLabel}>TOTAL SKUS</Text>
                        <Text style={styles.metaValue}>{data.totalSkusLabel}</Text>
                    </View>
                </View>

                <Text style={styles.stepTitle}>STEP 1 — PICK FROM SHELF</Text>
                <View style={styles.tableHeader}>
                    <Text style={[styles.headerText, styles.colSupplement]}>SUPPLEMENT</Text>
                    <Text style={[styles.headerText, styles.colForm]}>FORM</Text>
                    <Text style={[styles.headerText, styles.colQty]}>QTY</Text>
                </View>
                {data.pickLines.map((line, i) => (
                    <View key={`${line.skuCode}-${i}`} style={styles.tableRow}>
                        <Text style={[styles.cellText, styles.colSupplement]}>{line.supplement}</Text>
                        <Text style={[styles.cellText, styles.colForm]}>{line.form}</Text>
                        <Text style={[styles.cellText, styles.colQty]}>{line.qty}</Text>
                    </View>
                ))}
                <Text style={styles.totalRow}>
                    Total capsules to pick {data.totalUnits}
                </Text>

                <Text style={[styles.stepTitle, { marginTop: 16 }]}>
                    STEP 2 — FILL SACHETS PER SLOT
                </Text>
                {data.sachetSlots.map((slot) => (
                    <View key={slot.slotLabel} style={styles.slotBlock}>
                        <Text style={styles.slotLabel}>{slot.slotLabel}</Text>
                        {slot.lines.length === 0 ? (
                            <Text style={styles.slotEmpty}>Not in this plan</Text>
                        ) : (
                            slot.lines.map((line, i) => (
                                <Text key={i} style={styles.slotLine}>
                                    {line}
                                </Text>
                            ))
                        )}
                    </View>
                ))}

                <View style={styles.footer}>
                    <Text style={styles.footerField}>PACKED BY</Text>
                    <Text style={styles.footerField}>QC CHECKED BY</Text>
                    <Text style={styles.footerField}>DISPATCH TIME</Text>
                </View>
                <Text style={styles.pageNum}>— 1 of 1 —</Text>
            </Page>
        </Document>
    );
}
