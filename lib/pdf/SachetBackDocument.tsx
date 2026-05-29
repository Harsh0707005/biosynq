import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { SachetBackData } from '@/lib/ops/stickerData';

const FOREST = '#1e4a30';
const INK = '#1a1a18';
const MUTED = '#6b6b66';
const RULE = '#d4d4ce';

const styles = StyleSheet.create({
    page: {
        paddingTop: 22,
        paddingBottom: 22,
        paddingHorizontal: 26,
        fontFamily: 'Helvetica',
        fontSize: 8,
        color: INK,
    },
    header: {
        marginBottom: 10,
    },
    dayTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        color: INK,
    },
    subtitle: {
        fontSize: 9,
        color: MUTED,
        marginTop: 2,
    },
    patientId: {
        fontSize: 8,
        fontFamily: 'Courier',
        color: MUTED,
        marginTop: 4,
        marginBottom: 10,
    },
    slotBlock: {
        marginBottom: 8,
    },
    slotLabel: {
        fontSize: 8,
        fontWeight: 'bold',
        color: FOREST,
        marginBottom: 4,
        letterSpacing: 0.5,
    },
    suppName: {
        fontSize: 9,
        fontWeight: 'bold',
        marginBottom: 1,
    },
    bullet: {
        fontSize: 7.5,
        color: MUTED,
        marginLeft: 8,
        marginBottom: 1,
    },
    divider: {
        borderBottomWidth: 1,
        borderBottomColor: RULE,
        marginVertical: 6,
    },
    brand: {
        position: 'absolute',
        bottom: 16,
        right: 26,
        fontSize: 7,
        letterSpacing: 2,
        color: FOREST,
    },
});

export function SachetBackDocument({ data }: { data: SachetBackData }) {
    return (
        <Document>
            {data.days.map((day) => (
                <Page key={day.dayNumber} size={[256, 199]} style={styles.page}>
                    <View style={styles.header}>
                        <Text style={styles.dayTitle}>Day {day.dayNumber}</Text>
                        <Text style={styles.subtitle}>Your daily stack</Text>
                        <Text style={styles.patientId}>{data.patientId}</Text>
                    </View>

                    {day.slots.map((slot, si) => (
                        <View key={`${day.dayNumber}-${si}`} style={styles.slotBlock}>
                            {si > 0 ? <View style={styles.divider} /> : null}
                            <Text style={styles.slotLabel}>{slot.slotLabel}</Text>
                            {slot.supplements.map((supp, ii) => (
                                <View key={`${supp.name}-${ii}`} style={{ marginBottom: 4 }}>
                                    <Text style={styles.suppName}>{supp.name}</Text>
                                    <Text style={styles.bullet}>• {supp.formLabel}</Text>
                                    <Text style={styles.bullet}>• Color - {supp.colorLabel}</Text>
                                </View>
                            ))}
                        </View>
                    ))}
                    <Text style={styles.brand}>UVERAA</Text>
                </Page>
            ))}
        </Document>
    );
}
