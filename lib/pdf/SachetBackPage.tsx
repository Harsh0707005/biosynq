import React from 'react';
import { Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { SachetBackData, SachetBackDay } from '@/lib/ops/stickerData';
import {
    INK,
    RULE,
    SLOT_HEADER,
    STICKER_PAGE_SIZE,
} from '@/lib/pdf/sachetStickerStyles';

const styles = StyleSheet.create({
    page: {
        paddingTop: 8,
        paddingBottom: 6,
        paddingHorizontal: 8,
        fontFamily: 'Helvetica',
        fontSize: 7,
        color: INK,
        flexDirection: 'column',
    },
    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 4,
    },
    dayTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        width: '30%',
    },
    stackTitle: {
        fontSize: 7,
        width: '40%',
        textAlign: 'center',
        paddingTop: 2,
    },
    colorRef: {
        fontSize: 6,
        width: '30%',
        textAlign: 'right',
        paddingTop: 2,
    },
    slotBlock: {
        marginBottom: 3,
    },
    slotHeader: {
        backgroundColor: SLOT_HEADER,
        paddingVertical: 2,
        paddingHorizontal: 4,
        marginBottom: 0,
    },
    slotHeaderText: {
        color: '#ffffff',
        fontSize: 6.5,
        fontWeight: 'bold',
    },
    tableHeader: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: RULE,
        paddingVertical: 1.5,
        paddingHorizontal: 3,
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: RULE,
        paddingVertical: 1.5,
        paddingHorizontal: 3,
    },
    colName: { width: '42%', fontSize: 6 },
    colForm: { width: '33%', fontSize: 6, textAlign: 'center' },
    colColor: { width: '25%', fontSize: 6, textAlign: 'right' },
    patientId: {
        fontFamily: 'Courier',
        fontSize: 6,
        marginTop: 4,
    },
});

export function SachetBackPage({
    data,
    day,
}: {
    data: SachetBackData;
    day: SachetBackDay;
}) {
    return (
        <Page size={STICKER_PAGE_SIZE} style={styles.page}>
            <View style={styles.topRow}>
                <Text style={styles.dayTitle}>Day {day.dayNumber}</Text>
                <Text style={styles.stackTitle}>Your daily stack</Text>
                <Text style={styles.colorRef}>Colour for Reference</Text>
            </View>

            {day.slots.map((slot, si) => (
                <View key={`${day.dayNumber}-slot-${si}`} style={styles.slotBlock}>
                    <View style={styles.slotHeader}>
                        <Text style={styles.slotHeaderText}>{slot.slotLabel}</Text>
                    </View>
                    {slot.supplements.map((supp, ii) => (
                        <View key={`${supp.name}-${ii}`} style={styles.tableRow}>
                            <Text style={styles.colName}>{supp.name}</Text>
                            <Text style={styles.colForm}>{supp.formLabel}</Text>
                            <Text style={styles.colColor}>{supp.colorLabel}</Text>
                        </View>
                    ))}
                </View>
            ))}

            <Text style={styles.patientId}>{data.patientId}</Text>
        </Page>
    );
}
