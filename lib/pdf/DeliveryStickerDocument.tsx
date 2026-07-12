import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { DeliveryStickerData } from '@/lib/ops/deliveryStickerData';
import {
    OUTER_BOX_PAGE_SIZE,
    OUTER_FOREST,
    OUTER_INK,
    OUTER_MUTED,
    OUTER_RULE,
} from '@/lib/pdf/outerBoxStickerStyles';

const styles = StyleSheet.create({
    page: {
        paddingTop: 7,
        paddingBottom: 7,
        paddingHorizontal: 7,
        fontFamily: 'Helvetica',
        fontSize: 4.5,
        color: OUTER_INK,
        flexDirection: 'column',
    },
    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 5,
    },
    header: {
        alignItems: 'flex-end',
    },
    brand: {
        fontSize: 8,
        fontWeight: 'bold',
        letterSpacing: 2,
        color: OUTER_FOREST,
        marginBottom: 1,
    },
    kitType: {
        fontSize: 3.5,
        color: OUTER_MUTED,
    },
    paymentBadge: {
        fontSize: 4,
        fontWeight: 'bold',
        color: OUTER_FOREST,
        borderWidth: 0.5,
        borderColor: OUTER_FOREST,
        paddingVertical: 1.5,
        paddingHorizontal: 3,
        borderRadius: 2,
    },
    sectionTitle: {
        fontSize: 4,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        marginBottom: 3,
        color: OUTER_MUTED,
        textTransform: 'uppercase',
    },
    shipToBlock: {
        borderWidth: 0.5,
        borderColor: OUTER_RULE,
        borderRadius: 2,
        paddingVertical: 6,
        paddingHorizontal: 4,
    },
    customerName: {
        fontSize: 9,
        fontWeight: 'bold',
        marginBottom: 5,
    },
    divider: {
        borderTopWidth: 0.5,
        borderTopColor: OUTER_RULE,
        marginVertical: 4,
    },
    fieldRow: {
        flexDirection: 'row',
        marginBottom: 5,
    },
    fieldCell: {
        flex: 1,
    },
    fieldLabel: {
        fontSize: 3.5,
        color: OUTER_MUTED,
        textTransform: 'uppercase',
        letterSpacing: 0.3,
        marginBottom: 1.5,
    },
    fieldValue: {
        fontSize: 6,
        fontWeight: 'bold',
        lineHeight: 1.3,
    },
    addressNote: {
        fontSize: 3.5,
        color: OUTER_MUTED,
        marginTop: 1,
        fontStyle: 'italic',
    },
});

function Field({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <View style={styles.fieldCell}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <Text style={styles.fieldValue}>{value}</Text>
        </View>
    );
}

export function DeliveryStickerDocument({ data }: { data: DeliveryStickerData }) {
    return (
        <Document>
            <Page size={OUTER_BOX_PAGE_SIZE} style={styles.page}>
                <View style={styles.topRow}>
                    <View>
                        <Text style={styles.brand}>UVERAA</Text>
                        <Text style={styles.kitType}>Personalized Health Supplement Kit</Text>
                    </View>
                    <View style={styles.header}>
                        <Text style={styles.paymentBadge}>{data.paymentLabel}</Text>
                    </View>
                </View>

                <Text style={styles.sectionTitle}>Ship To</Text>
                <View style={styles.shipToBlock}>
                    <Text style={styles.customerName}>{data.customerName}</Text>

                    <View style={styles.fieldRow}>
                        <Field label="Mobile" value={data.phoneNumber} />
                    </View>

                    <View style={styles.fieldRow}>
                        <Field
                            label="Address"
                            value={
                                data.addressLine
                                    ? [data.addressLine, [data.city, data.state].filter(Boolean).join(', '), data.pincode]
                                          .filter(Boolean)
                                          .join(', ')
                                    : data.city ?? 'Not on file — contact customer before dispatch'
                            }
                        />
                    </View>
                    {!data.addressLine && !data.city && (
                        <Text style={[styles.addressNote, { marginTop: -3, marginBottom: 5 }]}>
                            No address on record. Confirm with customer via phone before shipping.
                        </Text>
                    )}

                    <View style={styles.divider} />

                    <View style={styles.fieldRow}>
                        <Field label="Order ID" value={data.uvOrderId} />
                        <Field label="Order Date" value={data.orderDateLabel} />
                    </View>

                    <View style={[styles.fieldRow, { marginBottom: 0 }]}>
                        <Field label="Plan Month" value={data.planMonthLabel} />
                    </View>
                </View>
            </Page>
        </Document>
    );
}
