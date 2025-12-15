import React from 'react';
import { Document, Page, Text, View, StyleSheet, Font, Image } from '@react-pdf/renderer';
import { Deficiency, NutrientRecommendation } from '@/lib/types/quiz';

// Register fonts
// Note: In production, you'd want to register a real font file. 
// For now we use standard Helvetica which is built-in.
Font.register({
    family: 'Helvetica-Bold',
    src: 'https://fonts.gstatic.com/s/helveticaneue/v70/1Ptsg8zYS_SKggPNyC0IT4ttDfA.ttf' // Placeholder or system font
});

const styles = StyleSheet.create({
    page: {
        flexDirection: 'column',
        backgroundColor: '#ffffff',
        padding: 30,
        fontFamily: 'Helvetica',
    },
    header: {
        marginBottom: 20,
        borderBottomWidth: 2,
        borderBottomColor: '#0d9488', // teal-600
        paddingBottom: 10,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 24,
        color: '#0f172a', // slate-900
        fontWeight: 'bold',
    },
    headerSubtitle: {
        fontSize: 10,
        color: '#64748b', // slate-500
    },
    sectionTitle: {
        fontSize: 18,
        color: '#0d9488',
        marginBottom: 10,
        marginTop: 20,
        fontWeight: 'bold',
    },
    row: {
        flexDirection: 'row',
        marginBottom: 5,
    },
    col: {
        flex: 1,
    },
    scoreCard: {
        backgroundColor: '#f0fdfa', // teal-50
        padding: 10,
        borderRadius: 8,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: '#ccfbf1', // teal-100
    },
    scoreRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 5,
    },
    scoreLabel: {
        fontSize: 12,
        color: '#334155',
    },
    scoreValue: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#0d9488',
    },
    deficiencyItem: {
        marginBottom: 8,
        padding: 8,
        backgroundColor: '#fff7ed', // orange-50
        borderRadius: 6,
        borderLeftWidth: 4,
        borderLeftColor: '#f97316', // orange-500
    },
    deficiencyTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#9a3412', // orange-900
    },
    deficiencyText: {
        fontSize: 10,
        color: '#431407', // orange-950
    },
    planCard: {
        marginBottom: 10,
        padding: 10,
        backgroundColor: '#f8fafc', // slate-50
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#e2e8f0', // slate-200
    },
    planTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#1e293b', // slate-800
        marginBottom: 5,
    },
    planDetail: {
        fontSize: 10,
        color: '#475569', // slate-600
        marginBottom: 2,
    },
    footer: {
        position: 'absolute',
        bottom: 30,
        left: 30,
        right: 30,
        textAlign: 'center',
        fontSize: 8,
        color: '#94a3b8',
        borderTopWidth: 1,
        borderTopColor: '#e2e8f0',
        paddingTop: 10,
    },
});

// ... (imports remain)

interface ReportTemplateProps {
    userName: string;
    reportDate: string;
    scores: {
        energyScore: number;
        sleepScore: number;
        stressScore: number;
        gutScore: number;
        skinHairScore: number;
        hormonalScore: number;
        overallScore: number;
    };
    deficiencies: Deficiency[];
    nutrientPlan: NutrientRecommendation[];
    // NEW PROPS
    secondaryProfile?: {
        diet?: any;
        activity?: any;
        medical?: any;
        lifestyle?: any;
    };
    bloodTest?: {
        status: string;
        date: string | null;
        appointmentId?: string;
    };
}

export const ReportDocument = ({
    userName,
    reportDate,
    scores,
    deficiencies,
    nutrientPlan,
    secondaryProfile,
    bloodTest
}: ReportTemplateProps) => (
    <Document>
        <Page size="A4" style={styles.page}>

            {/* Header */}
            <View style={styles.header}>
                <View>
                    <Text style={styles.headerTitle}>MediPortal Health Report</Text>
                    <Text style={styles.headerSubtitle}>Comprehensive Clinical Analysis</Text>
                </View>
                <View>
                    <Text style={styles.headerSubtitle}>{reportDate}</Text>
                    <Text style={{ fontSize: 12, fontWeight: 'bold' }}>{userName}</Text>
                </View>
            </View>

            {/* Blood Test Status */}
            {bloodTest && (
                <View style={[styles.planCard, { backgroundColor: '#f0fdfa', borderColor: '#0d9488' }]}>
                    <Text style={[styles.planTitle, { color: '#0f766e' }]}>Blood Test Verification</Text>
                    <View style={styles.row}>
                        <Text style={styles.planDetail}>Status: </Text>
                        <Text style={[styles.planDetail, { fontWeight: 'bold', textTransform: 'uppercase' }]}>{bloodTest.status}</Text>
                    </View>
                    {bloodTest.date && (
                        <View style={styles.row}>
                            <Text style={styles.planDetail}>Appointment: </Text>
                            <Text style={styles.planDetail}>{new Date(bloodTest.date).toLocaleString()}</Text>
                        </View>
                    )}
                </View>
            )}

            {/* Body Scores */}
            <Text style={styles.sectionTitle}>Your Body Scores</Text>
            <View style={styles.scoreCard}>
                <View style={styles.scoreRow}>
                    <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#0f172a' }}>Overall Health Score</Text>
                    <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#0d9488' }}>{scores.overallScore}/100</Text>
                </View>
                <View style={{ height: 1, backgroundColor: '#0d9488', marginVertical: 8, opacity: 0.3 }} />

                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    <View style={{ width: '50%', paddingRight: 5 }}>
                        <ScoreItem label="Energy" score={scores.energyScore} />
                        <ScoreItem label="Sleep Quality" score={scores.sleepScore} />
                        <ScoreItem label="Stress Mgmt" score={scores.stressScore} />
                    </View>
                    <View style={{ width: '50%', paddingLeft: 5 }}>
                        <ScoreItem label="Gut Health" score={scores.gutScore} />
                        <ScoreItem label="Skin & Hair" score={scores.skinHairScore} />
                        <ScoreItem label="Hormonal" score={scores.hormonalScore} />
                    </View>
                </View>
            </View>

            {/* Secondary Profile (Review Answers) */}
            {secondaryProfile && (
                <View>
                    <Text style={styles.sectionTitle}>Clinical & Lifestyle Profile</Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                        {secondaryProfile.diet && (
                            <View style={[styles.planCard, { width: '48%' }]}>
                                <Text style={styles.planTitle}>Diet & Nutrition</Text>
                                <KeyValue label="Type" value={secondaryProfile.diet.dietType} />
                                <KeyValue label="Meals/Day" value={secondaryProfile.diet.mealsPerDay} />
                                <KeyValue label="Water" value={secondaryProfile.diet.waterIntake} />
                                <KeyValue label="Allergies" value={Array.isArray(secondaryProfile.diet.allergies) ? secondaryProfile.diet.allergies.join(', ') : 'None'} />
                            </View>
                        )}

                        {secondaryProfile.activity && (
                            <View style={[styles.planCard, { width: '48%' }]}>
                                <Text style={styles.planTitle}>Activity</Text>
                                <KeyValue label="Level" value={secondaryProfile.activity.activityLevel} />
                                <KeyValue label="Job" value={secondaryProfile.activity.jobNature} />
                                <KeyValue label="Exercises" value={Array.isArray(secondaryProfile.activity.exerciseType) ? secondaryProfile.activity.exerciseType.join(', ') : 'None'} />
                            </View>
                        )}

                        {secondaryProfile.medical && (
                            <View style={[styles.planCard, { width: '48%' }]}>
                                <Text style={styles.planTitle}>Medical History</Text>
                                <KeyValue label="Conditions" value={Array.isArray(secondaryProfile.medical.conditions) ? secondaryProfile.medical.conditions.join(', ') : 'None'} />
                                <KeyValue label="Meds" value={secondaryProfile.medical.medications || 'None'} />
                                <KeyValue label="Family Hx" value={Array.isArray(secondaryProfile.medical.familyHistory) ? secondaryProfile.medical.familyHistory.join(', ') : 'None'} />
                            </View>
                        )}

                        {secondaryProfile.lifestyle && (
                            <View style={[styles.planCard, { width: '48%' }]}>
                                <Text style={styles.planTitle}>Lifestyle</Text>
                                <KeyValue label="Sleep" value={secondaryProfile.lifestyle.sleepDuration} />
                                <KeyValue label="Smoking" value={secondaryProfile.lifestyle.smoking} />
                                <KeyValue label="Alcohol" value={secondaryProfile.lifestyle.alcohol} />
                                <KeyValue label="Stress" value={`${secondaryProfile.lifestyle.stressLevel}/10`} />
                            </View>
                        )}
                    </View>
                </View>
            )}

            {/* Deficiencies */}
            <Text style={styles.sectionTitle}>Detected Deficiency Patterns</Text>
            {deficiencies && deficiencies.length > 0 ? (
                deficiencies.map((d, i) => (
                    <View key={i} style={styles.deficiencyItem}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={styles.deficiencyTitle}>{d.name}</Text>
                            <Text style={{ fontSize: 10, fontWeight: 'bold', color: '#c2410c' }}>
                                {d.severity.toUpperCase()} Likelihood
                            </Text>
                        </View>
                        <Text style={styles.deficiencyText}>{d.description}</Text>
                    </View>
                ))
            ) : (
                <Text style={{ fontSize: 12, color: '#059669', fontStyle: 'italic' }}>
                    No significant deficiency patterns detected based on your inputs.
                </Text>
            )}

            {/* Nutrient Plan */}
            <PageBreakIfNeeded />
            <Text style={styles.sectionTitle}>Recommended Nutrient Plan</Text>
            {nutrientPlan && nutrientPlan.map((item, i) => (
                <View key={i} style={styles.planCard}>
                    <Text style={styles.planTitle}>{item.category}</Text>
                    <Text style={[styles.planDetail, { marginBottom: 4 }]}>
                        <Text style={{ fontWeight: 'bold' }}>Supplements: </Text>
                        {item.supplements.join(', ')}
                    </Text>
                    <Text style={styles.planDetail}>{item.why}</Text>
                    <Text style={[styles.planDetail, { marginTop: 4, fontStyle: 'italic' }]}>
                        Timeline: {item.timeline}
                    </Text>
                </View>
            ))}

            {/* Footer */}
            <Text style={styles.footer}>
                This report is generated by MediPortal AI based on lifestyle patterns.
                It is not a medical diagnosis. Please consult a physician before starting any new supplement regimen.
            </Text>
        </Page>
    </Document>
);

const KeyValue = ({ label, value }: { label: string, value: any }) => (
    <Text style={{ fontSize: 10, marginBottom: 2 }}>
        <Text style={{ fontWeight: 'bold', color: '#334155' }}>{label}: </Text>
        <Text style={{ color: '#475569' }}>{value || 'N/A'}</Text>
    </Text>
);

const PageBreakIfNeeded = () => (
    <View break />
);
// ... ScoreItem remains the same

const ScoreItem = ({ label, score }: { label: string, score: number }) => (
    <View style={styles.scoreRow}>
        <Text style={styles.scoreLabel}>{label}</Text>
        <Text style={styles.scoreValue}>{score}</Text>
    </View>
);
