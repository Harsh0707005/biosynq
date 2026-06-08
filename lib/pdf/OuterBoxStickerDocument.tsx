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
        paddingTop: 10,
        paddingBottom: 8,
        paddingHorizontal: 10,
        fontFamily: 'Helvetica',
        fontSize: 5.5,
        color: OUTER_INK,
        lineHeight: 1.25,
    },
    brand: {
        fontSize: 11,
        fontWeight: 'bold',
        letterSpacing: 2.2,
        color: OUTER_FOREST,
        marginBottom: 1,
    },
    kitType: {
        fontSize: 5,
        color: OUTER_MUTED,
        marginBottom: 5,
    },
    customerName: {
        fontSize: 7.5,
        fontWeight: 'bold',
        marginBottom: 2,
    },
    planMonth: {
        fontSize: 5.5,
        color: OUTER_MUTED,
        marginBottom: 2,
    },
    kitId: {
        fontSize: 5.5,
        fontWeight: 'bold',
        marginBottom: 6,
    },
    sectionTitle: {
        fontSize: 5,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        marginBottom: 4,
        textTransform: 'uppercase',
    },
    ingredientBlock: {
        marginBottom: 4,
    },
    ingredientTitle: {
        fontSize: 5.5,
        fontWeight: 'bold',
    },
    ingredientForm: {
        fontSize: 5,
        color: OUTER_MUTED,
        marginBottom: 0.5,
    },
    ingredientText: {
        fontSize: 5,
        lineHeight: 1.3,
    },
    sectionLabel: {
        fontSize: 5,
        fontWeight: 'bold',
        marginTop: 3,
        marginBottom: 1,
    },
    bodyText: {
        fontSize: 5,
        lineHeight: 1.3,
    },
    footerTable: {
        marginTop: 5,
        borderTopWidth: 0.5,
        borderTopColor: OUTER_RULE,
        paddingTop: 4,
    },
    footerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    footerCell: {
        width: '30%',
    },
    footerLabel: {
        fontSize: 4.5,
        fontWeight: 'bold',
        marginBottom: 6,
    },
    footerLine: {
        borderBottomWidth: 0.5,
        borderBottomColor: OUTER_INK,
        height: 8,
    },
});

export function OuterBoxStickerDocument({ data }: { data: OuterBoxStickerData }) {
    return (
        <Document>
            <Page size={OUTER_BOX_PAGE_SIZE} style={styles.page}>
                <Text style={styles.brand}>UVERAA</Text>
                <Text style={styles.kitType}>Personalized Health Supplement Kit</Text>
                <Text style={styles.customerName}>{data.customerName}</Text>
                <Text style={styles.planMonth}>{data.planMonthLabel}</Text>
                <Text style={styles.kitId}>Kit ID: {data.kitId}</Text>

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

                <Text style={styles.sectionLabel}>ADDITIVES:</Text>
                <Text style={styles.bodyText}>{data.additives}</Text>

                <Text style={styles.sectionLabel}>ALLERGEN ADVISORY:</Text>
                <Text style={styles.bodyText}>{data.allergenAdvisory}</Text>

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
