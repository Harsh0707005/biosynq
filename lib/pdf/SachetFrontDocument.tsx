import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type { SachetFrontData } from '@/lib/ops/stickerData';

const FOREST = '#1e4a30';
const INK = '#1a1a18';
const MUTED = '#6b6b66';

const styles = StyleSheet.create({
    page: {
        paddingTop: 28,
        paddingBottom: 28,
        paddingHorizontal: 32,
        fontFamily: 'Helvetica',
        fontSize: 9,
        color: INK,
        justifyContent: 'center',
    },
    hi: {
        fontSize: 11,
        color: MUTED,
        marginBottom: 4,
    },
    name: {
        fontSize: 18,
        fontWeight: 'bold',
        color: INK,
        marginBottom: 16,
    },
    dayLabel: {
        fontSize: 8,
        letterSpacing: 3,
        color: MUTED,
        marginBottom: 2,
    },
    dayNum: {
        fontSize: 28,
        fontWeight: 'bold',
        color: FOREST,
        marginBottom: 14,
    },
    message: {
        fontSize: 11,
        lineHeight: 1.45,
        color: INK,
        marginBottom: 20,
        maxWidth: 320,
    },
    patientId: {
        fontSize: 9,
        fontFamily: 'Courier',
        color: MUTED,
        marginTop: 8,
    },
    brand: {
        position: 'absolute',
        top: 20,
        left: 32,
        fontSize: 8,
        letterSpacing: 2,
        color: FOREST,
    },
});

export function SachetFrontDocument({ data }: { data: SachetFrontData }) {
    return (
        <Document>
            {data.days.map((day) => (
                <Page key={day.dayNumber} size={[256, 199]} style={styles.page}>
                    <Text style={styles.brand}>UVERAA</Text>
                    <Text style={styles.hi}>Hi</Text>
                    <Text style={styles.name}>{data.firstName},</Text>
                    <Text style={styles.dayLabel}>DAY</Text>
                    <Text style={styles.dayNum}>{String(day.dayNumber).padStart(2, '0')}</Text>
                    <Text style={styles.message}>{day.message}</Text>
                    <Text style={styles.patientId}>{data.patientId}</Text>
                </Page>
            ))}
        </Document>
    );
}
