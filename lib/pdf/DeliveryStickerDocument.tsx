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
        paddingBottom: 5,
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
        paddingVertical: 5,
        paddingHorizontal: 4,
        marginBottom: 5,
    },
    customerName: {
        fontSize: 9,
        fontWeight: 'bold',
        marginBottom: 2.5,
    },
    phoneRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        marginBottom: 2.5,
    },
    fieldLabel: {
        fontSize: 3.5,
        color: OUTER_MUTED,
        marginRight: 2,
    },
    phoneValue: {
        fontSize: 6,
        fontWeight: 'bold',
    },
    addressValue: {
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
    footerTable: {
        marginTop: 'auto',
        borderTopWidth: 0.5,
        borderTopColor: OUTER_RULE,
        paddingTop: 3,
    },
    footerRow: {
        flexDirection: 'row',
    },
    footerCell: {
        flex: 1,
        marginRight: 3,
    },
    footerLabel: {
        fontSize: 3.5,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    footerValue: {
        fontSize: 4,
    },
});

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
                    <View style={styles.phoneRow}>
                        <Text style={styles.fieldLabel}>Mobile:</Text>
                        <Text style={styles.phoneValue}>{data.phoneNumber}</Text>
                    </View>
                    <Text style={styles.fieldLabel}>Address:</Text>
                    <Text style={styles.addressValue}>{data.city ?? 'Not on file — contact customer before dispatch'}</Text>
                    {!data.city && (
                        <Text style={styles.addressNote}>
                            No address on record. Confirm with customer via phone before shipping.
                        </Text>
                    )}
                </View>

                <View style={styles.footerTable}>
                    <View style={styles.footerRow}>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Kit ID</Text>
                            <Text style={styles.footerValue}>{data.kitId}</Text>
                        </View>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Order ID</Text>
                            <Text style={styles.footerValue}>{data.uvOrderId}</Text>
                        </View>
                    </View>
                    <View style={[styles.footerRow, { marginTop: 3 }]}>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Plan Month</Text>
                            <Text style={styles.footerValue}>{data.planMonthLabel}</Text>
                        </View>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Order Date</Text>
                            <Text style={styles.footerValue}>{data.orderDateLabel}</Text>
                        </View>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
