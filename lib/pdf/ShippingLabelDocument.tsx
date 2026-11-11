import React from 'react';
import { Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { partyBlock, type ShippingLabelData } from '@/lib/ops/shippingLabelData';

/**
 * A copy of the label NimbusPost generates, for the orders where their API gives us none.
 *
 * Laid out to match theirs rather than to our taste: ops already know where to look on this
 * label, the warehouse already cuts it to this size, and a courier counter that has seen a
 * thousand of them should not have to think about ours. Same quadrant on an A4 sheet, same cut
 * guides, same order of blocks — consignee, order barcode, payment and courier band, AWB
 * barcode, item table, pickup and return addresses.
 *
 * Black on white throughout. Thermal printers are monochrome, and a barcode printed as
 * mid-grey is a barcode that does not scan.
 */

/** A4, with the label occupying the top-left quadrant exactly as NimbusPost lays it out. */
const A4: [number, number] = [595.28, 841.89];
const LABEL_W = 288;
const LABEL_H = 414;

const styles = StyleSheet.create({
    page: { padding: 8, fontFamily: 'Times-Roman', color: '#000' },

    // The quadrant guides on their sheet, so the warehouse cuts where it always has.
    guideV: {
        position: 'absolute',
        left: A4[0] / 2,
        top: 0,
        bottom: 0,
        borderLeftWidth: 0.5,
        borderLeftColor: '#999',
        borderLeftStyle: 'dashed',
    },
    guideH: {
        position: 'absolute',
        top: A4[1] / 2,
        left: 0,
        right: 0,
        borderTopWidth: 0.5,
        borderTopColor: '#999',
        borderTopStyle: 'dashed',
    },

    label: { width: LABEL_W, minHeight: LABEL_H, borderWidth: 1, borderColor: '#000', padding: 8 },

    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    toLabel: { fontSize: 7, fontFamily: 'Times-Bold' },
    entity: { fontSize: 7, fontFamily: 'Times-Bold', textAlign: 'right', maxWidth: 150 },
    consigneeName: { fontSize: 8.5, fontFamily: 'Times-Bold', marginTop: 1 },
    consigneeLine: { fontSize: 7.5, lineHeight: 1.3 },

    barcodeWrap: { alignItems: 'center', marginTop: 6 },
    orderBarcode: { width: 230, height: 30 },
    orderBarcodeText: { fontSize: 7, marginTop: 1 },

    metaLine: { fontSize: 7, marginTop: 4 },
    metaStrong: { fontFamily: 'Times-Bold' },

    rule: { borderTopWidth: 1, borderTopColor: '#000', marginTop: 4 },

    band: { flexDirection: 'row', marginTop: 4 },
    bandLeft: { width: '42%', alignItems: 'center', justifyContent: 'center' },
    bandRight: { width: '58%', alignItems: 'center' },
    prepaid: { fontSize: 14, fontFamily: 'Times-Roman' },
    weight: { fontSize: 6.5, marginTop: 1 },
    courier: { fontSize: 8, fontFamily: 'Times-Bold', textAlign: 'center' },
    awbText: { fontSize: 7.5, fontFamily: 'Times-Bold', marginTop: 1 },
    dims: { fontSize: 6.5, marginTop: 1 },

    awbBarcodeWrap: { alignItems: 'center', marginTop: 5, marginBottom: 5 },
    awbBarcode: { width: 230, height: 42 },

    table: { borderWidth: 0.7, borderColor: '#000' },
    tr: { flexDirection: 'row', borderBottomWidth: 0.7, borderBottomColor: '#000' },
    trLast: { flexDirection: 'row' },
    th: { fontSize: 7, fontFamily: 'Times-Bold', textAlign: 'center', paddingVertical: 2 },
    td: { fontSize: 6.8, textAlign: 'center', paddingVertical: 3, paddingHorizontal: 2 },
    cSku: { width: '32%', borderRightWidth: 0.7, borderRightColor: '#000' },
    cName: { width: '40%', borderRightWidth: 0.7, borderRightColor: '#000' },
    cQty: { width: '12%', borderRightWidth: 0.7, borderRightColor: '#000' },
    cPrice: { width: '16%' },
    moreRow: { fontSize: 6.5, fontStyle: 'italic', paddingVertical: 2, paddingHorizontal: 3 },
    totalLabel: { width: '84%', borderRightWidth: 0.7, borderRightColor: '#000' },
    totalValue: { width: '16%' },

    addrRow: { flexDirection: 'row', marginTop: 5 },
    addrCol: { width: '50%', paddingRight: 5 },
    addrColRight: { width: '50%', paddingLeft: 5 },
    addrHead: { fontSize: 6.8, fontFamily: 'Times-Bold' },
    addrBody: { fontSize: 6.3, lineHeight: 1.3 },

    queryHead: { fontSize: 6.8, fontFamily: 'Times-Bold', marginTop: 4 },
    queryBody: { fontSize: 6.3 },
});

/** Their table clips a long product name rather than wrapping it onto a second line. */
function clip(text: string, max: number): string {
    const t = text.trim();
    return t.length > max ? `${t.slice(0, max)}…` : t;
}

/**
 * "Rs" rather than the rupee sign. The standard PDF fonts have no glyph for it, and a missing
 * glyph prints as a hollow box — worse on a label a courier has to read than the plain letters.
 */
const rupees = (n: number) =>
    `Rs ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;

export function ShippingLabelDocument({
    data,
    orderBarcode,
    awbBarcode,
}: {
    data: ShippingLabelData;
    /** PNG data URL, Code 128 of the UV order reference. */
    orderBarcode: string;
    /** PNG data URL, Code 128 of the courier AWB. */
    awbBarcode: string;
}) {
    return (
        <Document title={`Shipping label ${data.awb}`}>
            <Page size={A4} style={styles.page}>
                <View style={styles.guideV} fixed />
                <View style={styles.guideH} fixed />

                <View style={styles.label}>
                    <View style={styles.topRow}>
                        <View>
                            <Text style={styles.toLabel}>To:</Text>
                            <Text style={styles.consigneeName}>{data.consigneeName}</Text>
                            {data.consigneeLines.map((line, i) => (
                                <Text key={i} style={styles.consigneeLine}>
                                    {line}
                                </Text>
                            ))}
                        </View>
                        <Text style={styles.entity}>{data.entityName}</Text>
                    </View>

                    <View style={styles.barcodeWrap}>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
                        <Image style={styles.orderBarcode} src={orderBarcode} />
                        <Text style={styles.orderBarcodeText}>{data.orderRef}</Text>
                    </View>

                    <Text style={styles.metaLine}>
                        Order Date: <Text style={styles.metaStrong}>{formatDate(data.orderDate)}</Text>
                    </Text>
                    <Text style={styles.metaLine}>
                        Total: <Text style={styles.metaStrong}>{rupees(data.orderTotal)}</Text>
                    </Text>

                    <View style={styles.rule} />

                    <View style={styles.band}>
                        <View style={styles.bandLeft}>
                            <Text style={styles.prepaid}>{data.paymentMode}</Text>
                            {data.weightKg != null && (
                                <Text style={styles.weight}>WEIGHT : {data.weightKg} KG</Text>
                            )}
                        </View>
                        <View style={styles.bandRight}>
                            <Text style={styles.courier}>{data.courierName}</Text>
                            <Text style={styles.awbText}>{data.awb}</Text>
                            {data.dimensionsCm && (
                                <Text style={styles.dims}>Dimensions (cm): {data.dimensionsCm}</Text>
                            )}
                        </View>
                    </View>

                    <View style={styles.awbBarcodeWrap}>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
                        <Image style={styles.awbBarcode} src={awbBarcode} />
                    </View>

                    <View style={styles.table}>
                        <View style={styles.tr}>
                            <Text style={[styles.th, styles.cSku]}>SKU</Text>
                            <Text style={[styles.th, styles.cName]}>Item Name</Text>
                            <Text style={[styles.th, styles.cQty]}>Qty.</Text>
                            <Text style={[styles.th, styles.cPrice]}>Unit Price</Text>
                        </View>

                        {data.items.map((item, i) => (
                            <View key={i} style={styles.tr}>
                                <Text style={[styles.td, styles.cSku]}>{item.sku}</Text>
                                <Text style={[styles.td, styles.cName]}>{clip(item.name, 20)}</Text>
                                <Text style={[styles.td, styles.cQty]}>{item.qty}</Text>
                                <Text style={[styles.td, styles.cPrice]}>{rupees(item.unitPrice)}</Text>
                            </View>
                        ))}

                        {data.hiddenItemCount > 0 && (
                            <View style={styles.tr}>
                                <Text style={styles.moreRow}>
                                    + {data.hiddenItemCount} more item
                                    {data.hiddenItemCount === 1 ? '' : 's'}
                                </Text>
                            </View>
                        )}

                        <View style={styles.trLast}>
                            <Text style={[styles.td, styles.totalLabel, styles.metaStrong]}>Total</Text>
                            <Text style={[styles.td, styles.totalValue]}>{rupees(data.orderTotal)}</Text>
                        </View>
                    </View>

                    <View style={styles.addrRow}>
                        <View style={styles.addrCol}>
                            {data.pickup && (
                                <>
                                    <Text style={styles.addrHead}>Pickup Address:</Text>
                                    <Text style={styles.addrBody}>{partyBlock(data.pickup, true)}</Text>
                                </>
                            )}
                        </View>
                        <View style={styles.addrColRight}>
                            {data.returnTo && (
                                <>
                                    <Text style={styles.addrHead}>Return Address:</Text>
                                    <Text style={styles.addrBody}>{partyBlock(data.returnTo, false)}</Text>
                                </>
                            )}
                        </View>
                    </View>

                    <Text style={styles.queryHead}>For any query please contact:</Text>
                    <Text style={styles.queryBody}>Email: {data.supportEmail}</Text>
                </View>
            </Page>
        </Document>
    );
}

function formatDate(d: Date): string {
    // "November 11, 2026" — the order NimbusPost prints it in.
    return new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
    }).format(d);
}
