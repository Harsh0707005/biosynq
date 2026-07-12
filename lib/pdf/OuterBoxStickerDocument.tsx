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
        marginBottom: 4,
    },
    customerBlock: {
        flex: 1,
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
    customerName: {
        fontSize: 6.5,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    planMonth: {
        fontSize: 4.5,
        color: OUTER_MUTED,
        marginBottom: 1,
    },
    kitId: {
        fontSize: 4.5,
        fontWeight: 'bold',
    },
    sectionTitle: {
        fontSize: 4,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        marginBottom: 2.5,
        textTransform: 'uppercase',
    },
    ingredientBlock: {
        marginBottom: 2,
    },
    ingredientTitleRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        marginBottom: 0.5,
    },
    ingredientTitle: {
        fontSize: 4.5,
        fontWeight: 'bold',
    },
    ingredientForm: {
        fontSize: 4,
        color: OUTER_MUTED,
        marginLeft: 1.5,
    },
    ingredientText: {
        fontSize: 4,
        lineHeight: 1.2,
    },
    additivesBlock: {
        marginTop: 2.5,
        marginBottom: 2.5,
    },
    sectionLabel: {
        fontSize: 4,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    bodyText: {
        fontSize: 4,
        lineHeight: 1.2,
    },
    allergenBlock: {
        marginBottom: 2.5,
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
        marginBottom: 4,
    },
    footerValue: {
        fontSize: 4,
        marginBottom: 1,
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
                        <View style={styles.ingredientTitleRow}>
                            <Text style={styles.ingredientTitle}>{row.title}</Text>
                            <Text style={styles.ingredientForm}>({row.formLabel})</Text>
                        </View>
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
                            <Text style={styles.footerValue}>{data.mrpLabel}</Text>
                            <View style={styles.footerLine} />
                        </View>
                        <View style={styles.footerCell}>
                            <Text style={styles.footerLabel}>Mfg. Date</Text>
                            <Text style={styles.footerValue}>{data.mfgDateLabel}</Text>
                            <View style={styles.footerLine} />
                        </View>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
