import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { OuterBoxStickerData } from '@/lib/ops/outerBoxStickerData';
import {
    OUTER_BOX_PAGE_SIZE,
    OUTER_FOREST,
    OUTER_INK,
    OUTER_MUTED,
    OUTER_RULE,
} from '@/lib/pdf/outerBoxStickerStyles';

const styles = StyleSheet.create({
    page: {
        paddingTop: 8,
        paddingBottom: 6,
        paddingHorizontal: 8,
        fontFamily: 'Helvetica',
        fontSize: 5,
        color: OUTER_INK,
        flexDirection: 'column',
    },
    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 5,
    },
    customerBlock: {
        flex: 1,
    },
    header: {
        alignItems: 'flex-end',
    },
    brand: {
        fontSize: 9,
        fontWeight: 'bold',
        letterSpacing: 2,
        color: OUTER_FOREST,
        marginBottom: 1,
    },
    kitType: {
        fontSize: 4,
        color: OUTER_MUTED,
    },
    customerName: {
        fontSize: 7,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    planMonth: {
        fontSize: 5,
        color: OUTER_MUTED,
        marginBottom: 1,
    },
    kitId: {
        fontSize: 5,
        fontWeight: 'bold',
    },
    sectionTitle: {
        fontSize: 4.5,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        marginBottom: 3,
        textTransform: 'uppercase',
    },
    ingredientBlock: {
        marginBottom: 3,
    },
    ingredientTitle: {
        fontSize: 5,
        fontWeight: 'bold',
        marginBottom: 0.5,
    },
    ingredientForm: {
        fontSize: 4.5,
        color: OUTER_MUTED,
        marginBottom: 0.5,
    },
    ingredientText: {
        fontSize: 4.5,
        lineHeight: 1.25,
    },
    additivesBlock: {
        marginTop: 3,
        marginBottom: 3,
    },
    sectionLabel: {
        fontSize: 4.5,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    bodyText: {
        fontSize: 4.5,
        lineHeight: 1.25,
    },
    allergenBlock: {
        marginBottom: 3,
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
        fontSize: 4,
        fontWeight: 'bold',
        marginBottom: 5,
    },
    footerLine: {
        borderBottomWidth: 0.5,
        borderBottomColor: OUTER_INK,
    },
});

export function OuterBoxStickerDocument({ data }: { data: OuterBoxStickerData }) {
    return (
        <Document>
            <Page size={OUTER_BOX_PAGE_SIZE} style={styles.page}>
                <View style={styles.topRow}>
                    <View style={styles.customerBlock}>
                        <Text style={styles.customerName}>{data.customerName}</Text>
                        <Text style={styles.planMonth}>{data.planMonthLabel}</Text>
                        <Text style={styles.kitId}>Kit ID: {data.kitId}</Text>
                    </View>
                    <View style={styles.header}>
                        <Text style={styles.brand}>UVERAA</Text>
                        <Text style={styles.kitType}>Personalized Health Supplement Kit</Text>
                    </View>
                </View>

                <Text style={styles.sectionTitle}>
                    Ingredients (per daily serving as prescribed)
                </Text>

                {data.ingredients.map((row, i) => (
                    <View key={`${row.title}-${i}`} style={styles.ingredientBlock}>
                        <Text style={styles.ingredientTitle}>{row.title}</Text>
                        <Text style={styles.ingredientForm}>({row.formLabel})</Text>
                        <Text style={styles.ingredientText}>{row.ingredients}</Text>
                    </View>
                ))}

                <View style={styles.additivesBlock}>
                    <Text style={styles.sectionLabel}>ADDITIVES:</Text>
                    <Text style={styles.bodyText}>{data.additives}</Text>
                </View>

                <View style={styles.allergenBlock}>
                    <Text style={styles.sectionLabel}>ALLERGEN ADVISORY:</Text>
                    <Text style={styles.bodyText}>{data.allergenAdvisory}</Text>
                </View>

                <View style={styles.footerTable}>
                    <View style={styles.footerRow}>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Batch No.</Text>
                            <View style={styles.footerLine} />
                        </View>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>MRP (Incl. taxes)</Text>
                            <View style={styles.footerLine} />
                        </View>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Mfg. Date</Text>
                            <View style={styles.footerLine} />
                        </View>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
