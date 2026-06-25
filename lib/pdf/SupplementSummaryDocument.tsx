import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { SupplementSummaryRow } from '@/lib/ops/pickSheetData';

const FOREST = '#1e4a30';
const INK = '#1a1a18';
const INK_MUTED = '#6b6b66';
const BORDER = '#d4d4ce';
const AMBER = '#b7680a';

const styles = StyleSheet.create({
    page: {
        paddingTop: 20,
        paddingBottom: 20,
        paddingHorizontal: 28,
        fontFamily: 'Helvetica',
        fontSize: 9,
        color: INK,
    },
    pageHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 8,
    },
    headerLeft: {
        flex: 1,
    },
    headerRight: {
        alignItems: 'flex-end',
    },
    brand: {
        fontSize: 18,
        fontWeight: 'bold',
        letterSpacing: 4,
        color: FOREST,
        marginBottom: 1,
    },
    company: {
        fontSize: 7,
        color: INK_MUTED,
        marginBottom: 0,
    },
    docTitle: {
        fontSize: 11,
        fontWeight: 'bold',
        letterSpacing: 2,
        marginBottom: 3,
    },
    orderId: {
        fontSize: 13,
        fontFamily: 'Courier',
        fontWeight: 'bold',
        marginBottom: 4,
    },
    subtitle: {
        fontSize: 8,
        color: INK_MUTED,
        marginBottom: 6,
    },
    metaRow: {
        flexDirection: 'row',
        gap: 20,
        marginBottom: 8,
    },
    metaLabel: {
        fontSize: 7,
        fontWeight: 'bold',
        letterSpacing: 0.8,
        color: INK_MUTED,
    },
    metaValue: {
        fontSize: 10,
        fontWeight: 'bold',
        marginTop: 2,
    },
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: FOREST,
        paddingVertical: 6,
        paddingHorizontal: 5,
    },
    headerText: {
        fontSize: 7,
        fontWeight: 'bold',
        letterSpacing: 0.6,
        color: '#ffffff',
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: BORDER,
        paddingVertical: 5,
        paddingHorizontal: 5,
    },
    tableRowAlt: {
        backgroundColor: '#fafaf8',
    },
    cell: { fontSize: 8, color: INK },
    colName: { width: '22%' },
    colDosage: { width: '18%' },
    colTiming: { width: '16%' },
    colDuration: { width: '10%' },
    colForm: { width: '10%' },
    colQty: { width: '8%', textAlign: 'right' },
    colTier: { width: '10%' },
    colSku: { width: '16%', fontFamily: 'Courier', fontSize: 7 },
    optionalPill: {
        fontSize: 7,
        color: AMBER,
        fontWeight: 'bold',
    },
    footer: {
        marginTop: 12,
        fontSize: 7,
        color: INK_MUTED,
        lineHeight: 1.4,
    },
});

export function SupplementSummaryDocument({
    uvOrderId,
    customerName,
    planMonth,
    printDate,
    rows,
}: {
    uvOrderId: string;
    customerName: string;
    planMonth: string;
    printDate: string;
    rows: SupplementSummaryRow[];
}) {
    return (
        <Document>
            <Page size="A4" style={styles.page}>
                <View style={styles.pageHeader}>
                    <View style={styles.headerLeft}>
                        <Text style={styles.docTitle}>SUPPLEMENT SUMMARY</Text>
                        <Text style={styles.orderId}>{uvOrderId}</Text>
                        <Text style={styles.subtitle}>
                            Warehouse & QC reference — core and optional SKUs for this kit
                        </Text>
                    </View>
                    <View style={styles.headerRight}>
                        <Text style={styles.brand}>UVERAA</Text>
                        <Text style={styles.company}>Virtu AI Ventures Pvt Ltd</Text>
                    </View>
                </View>

                <View style={styles.metaRow}>
                    <View>
                        <Text style={styles.metaLabel}>CUSTOMER</Text>
                        <Text style={styles.metaValue}>{customerName}</Text>
                    </View>
                    <View>
                        <Text style={styles.metaLabel}>PLAN MONTH</Text>
                        <Text style={styles.metaValue}>{planMonth}</Text>
                    </View>
                    <View>
                        <Text style={styles.metaLabel}>PRINT DATE</Text>
                        <Text style={styles.metaValue}>{printDate}</Text>
                    </View>
                    <View>
                        <Text style={styles.metaLabel}>TOTAL SKUS</Text>
                        <Text style={styles.metaValue}>{rows.length}</Text>
                    </View>
                </View>

                <View style={styles.tableHeader}>
                    <Text style={[styles.headerText, styles.colName]}>SUPPLEMENT</Text>
                    <Text style={[styles.headerText, styles.colDosage]}>DOSAGE</Text>
                    <Text style={[styles.headerText, styles.colTiming]}>TIMING</Text>
                    <Text style={[styles.headerText, styles.colDuration]}>DURATION</Text>
                    <Text style={[styles.headerText, styles.colForm]}>FORM</Text>
                    <Text style={[styles.headerText, styles.colQty]}>PICK QTY</Text>
                    <Text style={[styles.headerText, styles.colTier]}>KIT</Text>
                    <Text style={[styles.headerText, styles.colSku]}>SKU ID</Text>
                </View>

                {rows.map((row, i) => (
                    <View
                        key={`${row.skuCode}-${i}`}
                        style={[styles.tableRow, i % 2 === 1 ? styles.tableRowAlt : {}]}
                    >
                        <Text style={[styles.cell, styles.colName]}>{row.name}</Text>
                        <Text style={[styles.cell, styles.colDosage]}>{row.dosage}</Text>
                        <Text style={[styles.cell, styles.colTiming]}>{row.timing}</Text>
                        <Text style={[styles.cell, styles.colDuration]}>{row.duration}</Text>
                        <Text style={[styles.cell, styles.colForm]}>{row.form}</Text>
                        <Text style={[styles.cell, styles.colQty]}>{row.pickQty}</Text>
                        <Text
                            style={[
                                styles.cell,
                                styles.colTier,
                                row.tier === 'Optional' ? styles.optionalPill : {},
                            ]}
                        >
                            {row.tier}
                        </Text>
                        <Text style={[styles.cell, styles.colSku]}>{row.skuCode}</Text>
                    </View>
                ))}

                <Text style={styles.footer}>
                    Pick quantities are for a 30-day kit. Sachet timing follows STEP 2 on the pick sheet.
                    Optional SKUs are included only when selected on the patient order.
                </Text>
            </Page>
        </Document>
    );
}
