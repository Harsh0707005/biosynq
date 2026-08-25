import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { OuterBoxStickerData } from '@/lib/ops/outerBoxStickerData';
import {
    OUTER_BOX_PAGE_SIZE,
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
        justifyContent: 'flex-start',
    },
    headerBlock: {
        marginBottom: 6,
        paddingBottom: 4,
        borderBottomWidth: 0.5,
        borderBottomColor: OUTER_RULE,
    },
    kitId: {
        fontSize: 7,
        fontWeight: 'bold',
        marginBottom: 2,
    },
    planMonth: {
        fontSize: 5,
        color: OUTER_MUTED,
    },
    sectionTitle: {
        fontSize: 4.5,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        marginBottom: 3.5,
        textTransform: 'uppercase',
    },
    ingredientBlock: {
        marginBottom: 3,
    },
    ingredientTitleRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        marginBottom: 1,
    },
    ingredientTitle: {
        fontSize: 5,
        fontWeight: 'bold',
    },
    ingredientForm: {
        fontSize: 4.5,
        color: OUTER_MUTED,
        marginLeft: 2,
    },
    ingredientText: {
        fontSize: 4.5,
        lineHeight: 1.25,
    },
    additivesBlock: {
        marginTop: 4,
        marginBottom: 4,
    },
    sectionLabel: {
        fontSize: 4.5,
        fontWeight: 'bold',
        marginBottom: 1.5,
    },
    bodyText: {
        fontSize: 4.5,
        lineHeight: 1.25,
    },
    allergenBlock: {
        marginBottom: 4,
    },
    footerTable: {
        marginTop: 4,
        borderTopWidth: 0.5,
        borderTopColor: OUTER_RULE,
        paddingTop: 4,
    },
    footerRow: {
        flexDirection: 'row',
    },
    footerCell: {
        flex: 1,
        marginRight: 4,
    },
    footerLabel: {
        fontSize: 4,
        fontWeight: 'bold',
        marginBottom: 4,
    },
    footerValue: {
        fontSize: 4.5,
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
                <View style={styles.headerBlock}>
                    <Text style={styles.kitId}>Kit ID: {data.kitId}</Text>
                    <Text style={styles.planMonth}>{data.planMonthLabel}</Text>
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
