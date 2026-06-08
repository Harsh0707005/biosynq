import React from 'react';
import { Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import type { SachetFrontData, SachetFrontDay } from '@/lib/ops/stickerData';
import {
    INK,
    ORANGE,
    STICKER_PAGE_SIZE,
    UVERAA_LOGO_PATH,
} from '@/lib/pdf/sachetStickerStyles';

const styles = StyleSheet.create({
    page: {
        padding: 10,
        fontFamily: 'Helvetica',
        color: INK,
    },
    card: {
        flex: 1,
        borderWidth: 4,
        borderColor: ORANGE,
        borderStyle: 'solid',
        paddingTop: 18,
        paddingBottom: 14,
        paddingHorizontal: 16,
        justifyContent: 'space-between',
    },
    brandRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 28,
    },
    logo: {
        width: 22,
        height: 22,
        marginRight: 8,
    },
    brand: {
        fontSize: 16,
        color: INK,
        letterSpacing: 0.2,
    },
    greeting: {
        fontSize: 22,
        fontWeight: 'bold',
        marginBottom: 10,
    },
    day: {
        fontSize: 18,
        fontWeight: 'bold',
        marginBottom: 18,
    },
    message: {
        fontFamily: 'Courier',
        fontSize: 11,
        lineHeight: 1.45,
        maxWidth: 170,
    },
    footer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
    },
    patientId: {
        fontFamily: 'Courier',
        fontSize: 8,
        color: INK,
    },
    disclaimer: {
        fontSize: 7,
        color: INK,
    },
});

export function SachetFrontPage({
    data,
    day,
}: {
    data: SachetFrontData;
    day: SachetFrontDay;
}) {
    return (
        <Page size={STICKER_PAGE_SIZE} style={styles.page}>
            <View style={styles.card}>
                <View>
                    <View style={styles.brandRow}>
                        <Image src={UVERAA_LOGO_PATH} style={styles.logo} />
                        <Text style={styles.brand}>uveraa</Text>
                    </View>
                    <Text style={styles.greeting}>Hi, {data.firstName}.</Text>
                    <Text style={styles.day}>Day {String(day.dayNumber).padStart(2, '0')}</Text>
                    <Text style={styles.message}>{day.message}</Text>
                </View>
                <View style={styles.footer}>
                    <Text style={styles.patientId}>{data.patientId}</Text>
                    <Text style={styles.disclaimer}>*Not for individual sales</Text>
                </View>
            </View>
        </Page>
    );
}
