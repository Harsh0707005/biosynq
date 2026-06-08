import React from 'react';
import { Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { SachetBackData, SachetBackDay } from '@/lib/ops/stickerData';
import {
    INK,
    ORANGE,
    RULE,
    SLOT_HEADER,
    STICKER_PAGE_SIZE,
} from '@/lib/pdf/sachetStickerStyles';

const styles = StyleSheet.create({
    page: {
        padding: 10,
        fontFamily: 'Helvetica',
        fontSize: 8,
        color: INK,
    },
    card: {
        flex: 1,
        borderWidth: 4,
        borderColor: ORANGE,
        borderStyle: 'solid',
        paddingTop: 12,
        paddingBottom: 12,
        paddingHorizontal: 12,
    },
    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 10,
    },
    dayTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        width: '30%',
    },
    stackTitle: {
        fontSize: 9,
        width: '40%',
        textAlign: 'center',
        paddingTop: 4,
    },
    colorRef: {
        fontSize: 8,
        width: '30%',
        textAlign: 'right',
        paddingTop: 4,
    },
    slotBlock: {
        marginBottom: 6,
    },
    slotHeader: {
        backgroundColor: SLOT_HEADER,
        paddingVertical: 4,
        paddingHorizontal: 6,
        marginBottom: 0,
    },
    slotHeaderText: {
        color: '#ffffff',
        fontSize: 8,
        fontWeight: 'bold',
    },
    tableHeader: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: RULE,
        paddingVertical: 3,
        paddingHorizontal: 4,
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: RULE,
        paddingVertical: 3,
        paddingHorizontal: 4,
    },
    colName: { width: '42%', fontSize: 7.5 },
    colForm: { width: '33%', fontSize: 7.5, textAlign: 'center' },
    colColor: { width: '25%', fontSize: 7.5, textAlign: 'right' },
    patientId: {
        fontFamily: 'Courier',
        fontSize: 8,
        marginTop: 8,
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
            <View style={styles.card}>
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
            </View>
        </Page>
    );
}
