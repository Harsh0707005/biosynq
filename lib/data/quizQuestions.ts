// Quiz questions data for all screens — UVERAA Master Questionnaire v2.0

import { QuizScreen } from '../types/quiz';
import { GOAL_SELECTION_OPTIONS } from './goalSelectionOptions';

export const QUIZ_SCREENS: QuizScreen[] = [
    // Screen 2: Profile
    {
        id: 'profile',
        title: "Let's Start With Your Profile",
        subtitle: 'Your biology changes with age, lifestyle & body composition — we factor all of that in.',
        questions: [
            {
                id: 'name',
                question: 'What is your name?',
                type: 'text',
                placeholder: 'Enter your name',
            },
            {
                id: 'age',
                question: 'What is your age?',
                type: 'number',
                placeholder: 'Enter your age',
            },
            {
                id: 'gender',
                question: 'What is your gender?',
                type: 'single',
                options: ['Male', 'Female'],
            },
            {
                id: 'height',
                question: 'Height',
                type: 'height',
                placeholder: 'Enter height',
            },
            {
                id: 'weight',
                question: 'Weight (kg)',
                type: 'number',
                placeholder: 'Enter weight in kg',
            },
            {
                id: 'waist_cm',
                question: 'Waist Circumference (cm)',
                type: 'number',
                optional: true,
                placeholder: 'Enter waist circumference in cm',
            },
            {
                id: 'pregnant',
                question: 'Are you currently pregnant?',
                type: 'single',
                options: ['Yes', 'No', 'Not sure'],
                conditional: { dependsOn: 'gender', value: 'Female' },
            },
            {
                id: 'breastfeeding',
                question: 'Are you currently breastfeeding?',
                type: 'single',
                options: ['Yes', 'No'],
                conditional: { dependsOn: 'pregnant', value: 'No' },
            },
            {
                id: 'whatsapp',
                question: 'WhatsApp Number',
                type: 'text',
                placeholder: 'Enter your WhatsApp number',
            },
        ],
        microPrompt: 'Your biology changes with age, lifestyle & body composition — we factor all of that in.',
    },

    // Screen 4: Goals
    {
        id: 'goal',
        title: 'Your Primary & Secondary Goal',
        subtitle: 'Multiple goals? No problem. Your plan will adjust to balance all of them.',
        questions: [
            {
                id: 'goals',
                question: 'Select your goals',
                type: 'goals',
                options: [...GOAL_SELECTION_OPTIONS],
            },
        ],
    },

    // Screen 5: Energy Assessment — feeds ESI
    {
        id: 'energy',
        title: 'Energy Assessment',
        questions: [
            {
                id: 'energyLevel',
                question: 'How are your energy levels during the day?',
                type: 'single',
                options: ['Very Low', 'Low', 'Average', 'High'],
            },
            {
                id: 'middayCrash',
                question: 'Do you feel mid-day energy crashes?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
            {
                id: 'wakeRefreshed',
                question: 'Do you wake up feeling refreshed?',
                type: 'single',
                options: ['Often', 'Sometimes', 'Never'],
            },
            {
                id: 'brainFog',
                question: 'Do you experience brain fog — mental cloudiness or slow thinking?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often — it affects my day'],
            },
        ],
        microPrompt: 'Energy patterns reveal metabolic efficiency and nutrient gaps.',
    },

    // Screen 6: Sleep Assessment — feeds SSI
    {
        id: 'sleep',
        title: 'Sleep Assessment',
        questions: [
            {
                id: 'sleepHours',
                question: 'How many hours do you sleep on average?',
                type: 'single',
                options: ['Less than 5 hours', '5–6 hours', '6–7 hours', 'More than 7 hours'],
            },
            {
                id: 'sleepQuality',
                question: 'How would you rate your sleep quality?',
                type: 'single',
                options: ['Poor', 'Okay', 'Good'],
            },
            {
                id: 'troubleFallingAsleep',
                question: 'Do you usually have trouble falling asleep?',
                type: 'single',
                options: ['Yes', 'Sometimes', 'No'],
            },
            {
                id: 'nightAwakenings',
                question: 'Do you wake up during the night?',
                type: 'single',
                options: ['Rarely', 'Sometimes', 'Often'],
            },
            {
                id: 'screenBeforeBed',
                question: 'Do you use your phone or watch TV in the 30 minutes before sleeping?',
                type: 'single',
                options: ['Yes — almost every night', 'Sometimes', 'Rarely or never'],
            },
            {
                id: 'sleepAffector',
                question: 'What affects your sleep the most? (Select all that apply)',
                type: 'multi',
                options: ['Overthinking', 'Irregular routine', 'Screen time', 'Late meals', 'Not sure'],
                conditional: { dependsOn: 'sleepQuality', value: ['Poor', 'Okay'] },
            },
        ],
        microPrompt: 'Sleep quality is one of the strongest predictors of biological health.',
    },

    // Screen 7: Stress Assessment — feeds TSI
    {
        id: 'stress',
        title: 'Stress Assessment',
        questions: [
            {
                id: 'stressSymptoms',
                question: 'Which of these describe your daily experience? (Select all that apply)',
                type: 'multi',
                options: [
                    'I feel stressed quite often',
                    'I find it hard to relax',
                    'I feel anxious or overwhelmed sometimes',
                    'I get irritated more easily than usual',
                    'I struggle to concentrate or stay focused',
                    'None of the above',
                ],
            },
            {
                id: 'mentalExhaustion',
                question: 'How often do you feel mentally exhausted?',
                type: 'single',
                options: ['Rarely', 'Sometimes', 'Often'],
                conditional: { dependsOn: 'stressSymptoms', value: '__any_stress__' },
            },
            {
                id: 'stressContributors',
                question: 'What contributes most to your stress? (Select all that apply)',
                type: 'multi',
                options: [
                    'Work pressure',
                    'Sleep issues',
                    'Personal life',
                    'Continuous worry',
                    'Physical fatigue',
                ],
                conditional: { dependsOn: 'stressSymptoms', value: '__any_stress__' },
            },
        ],
        microPrompt: 'Stress depletes key nutrients — identifying this early improves accuracy.',
    },

    // Screen 8: Gut Health — feeds GSI
    {
        id: 'gut',
        title: 'Gut Health',
        questions: [
            {
                id: 'bloating',
                question: 'Do you experience bloating after meals?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
            {
                id: 'bloatingTiming',
                question: 'When do you experience bloating most?',
                type: 'single',
                options: ['After heavy meals', 'After most meals', 'Random', 'Rarely'],
                conditional: { dependsOn: 'bloating', value: ['Sometimes', 'Often'] },
            },
            {
                id: 'acidity',
                question: 'Do you experience acidity or acid reflux?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
            {
                id: 'bowelRegularity',
                question: 'How regular are your bowel movements?',
                type: 'single',
                options: ['Very regular', 'Sometimes irregular', 'Frequently irregular'],
            },
            {
                id: 'bowelPatterns',
                question: 'How would you describe your bowel patterns?',
                type: 'single',
                options: ['Mostly constipated', 'Mostly loose', 'Alternating', 'Regular'],
                conditional: { dependsOn: 'bowelRegularity', value: ['Sometimes irregular', 'Frequently irregular'] },
            },
        ],
        microPrompt: 'Gut balance affects how well your body absorbs every nutrient.',
    },

    // Screen 9: Skin & Hair
    {
        id: 'skin_hair',
        title: 'Skin & Hair Health',
        questions: [
            {
                id: 'hairConcerns',
                question: 'What best describes your hair health? (Select all that apply)',
                type: 'multi',
                options: [
                    'I have noticeable hair fall',
                    'My hair feels thin or lacks volume',
                    'My hair grows very slowly',
                    'My hair feels dry or rough',
                    'My scalp feels itchy or flaky',
                    'My hair gets oily very quickly',
                    'None of these',
                ],
            },
            {
                id: 'hairConcernSeverity',
                question: 'How severe is this for you?',
                type: 'single',
                options: [
                    "Mild — I notice it but it doesn't bother me much",
                    'Moderate — it affects how I feel about my appearance',
                    "Severe — it's a significant concern for me",
                ],
                conditional: { dependsOn: 'hairConcerns', value: '__any_concern__' },
            },
            {
                id: 'hairFallStressSleep',
                question: 'Does hair fall increase during stress or lack of sleep?',
                type: 'single',
                options: ['Yes', 'Sometimes', 'No', 'Not sure'],
                conditional: { dependsOn: 'hairConcerns', value: '__any_concern__' },
            },
            {
                id: 'hairChangeDuration',
                question: 'How long have you been noticing hair changes?',
                type: 'single',
                options: ['<3 months', '3–6 months', '>6 months'],
                conditional: { dependsOn: 'hairConcerns', value: '__any_concern__' },
            },
            {
                id: 'skinConcerns',
                question: 'What best describes your skin health? (Select all that apply)',
                type: 'multi',
                options: [
                    'I get acne or frequent breakouts',
                    'My skin feels dry or dull',
                    'My skin gets oily or shiny often',
                    'I have uneven skin tone or dark spots',
                    'I get redness or irritation easily',
                    'My skin looks tired or lacks glow',
                    'None of these',
                ],
            },
            {
                id: 'skinConcernSeverity',
                question: 'How severe is this for you?',
                type: 'single',
                options: [
                    "Mild — I notice it but it doesn't bother me much",
                    'Moderate — it affects my confidence',
                    'Severe — it is a significant daily concern',
                ],
                conditional: { dependsOn: 'skinConcerns', value: '__any_concern__' },
            },
            {
                id: 'skinOiliness',
                question: 'How would you describe your skin oiliness?',
                type: 'single',
                options: ['Very oily', 'Moderately oily', 'Combination', 'Mostly dry'],
                conditional: { dependsOn: 'skinConcerns', value: '__any_concern__' },
            },
            {
                id: 'breakoutTiming',
                question: 'When do breakouts usually happen?',
                type: 'single',
                options: ['During stress', 'Around menstrual cycle', 'After oily food', 'Randomly', 'Rarely'],
                conditional: { dependsOn: 'skinConcerns', value: '__any_concern__' },
            },
        ],
        microPrompt: 'These signs help us identify nutrient gaps related to skin, repair, inflammation and hair strength.',
    },

    // Screen 10: Immunity & Inflammation — feeds ILI
    {
        id: 'immunity',
        title: 'Immunity & Inflammation',
        questions: [
            {
                id: 'sickFrequency',
                question: 'How often do you fall sick (cold, fever, throat, infections)?',
                type: 'single',
                options: ['Rarely', '1–2 times a year', '3–4 times a year', 'Very often'],
            },
            {
                id: 'seasonalAllergies',
                question: 'Do you have seasonal allergies?',
                type: 'single',
                options: ['Yes', 'No', 'Not sure'],
            },
            {
                id: 'jointPainFrequency',
                question: 'Do you experience joint pain or stiffness?',
                type: 'single',
                options: ['Never', 'Occasionally (a few times a month)', 'Weekly', 'Daily or almost daily'],
            },
        ],
        microPrompt: 'Low immunity is strongly linked to micronutrient imbalance.',
    },

    // Screen 11: Hormonal Health — feeds HRI
    {
        id: 'hormonal',
        title: 'Hormonal Health',
        questions: [
            // Female questions
            {
                id: 'periodsRegular',
                question: 'Are your periods regular?',
                type: 'single',
                options: ['Yes — mostly regular (25–32 day cycle)', 'No — irregular or skipped periods', 'Not applicable (menopause/other)'],
                conditional: { dependsOn: 'gender', value: 'Female' },
            },
            {
                id: 'periodsHeavyPainful',
                question: 'Are your periods usually heavy or painful?',
                type: 'single',
                options: ['Yes', 'No'],
                conditional: {
                    dependsOn: 'periodsRegular',
                    value: ['Yes — mostly regular (25–32 day cycle)', 'No — irregular or skipped periods'],
                },
            },
            {
                id: 'pmsSeverity',
                question: 'How severe are your PMS symptoms?',
                type: 'single',
                options: ['Mild or none', 'Moderate', 'Severe'],
                conditional: {
                    dependsOn: 'periodsRegular',
                    value: ['Yes — mostly regular (25–32 day cycle)', 'No — irregular or skipped periods'],
                },
            },
            {
                id: 'pcosDiagnosed',
                question: 'Have you been diagnosed with PCOS?',
                type: 'single',
                options: ['Yes', 'No', 'Not sure'],
                conditional: { dependsOn: 'gender', value: 'Female' },
            },
            // Female dynamic follow-ups (shown if irregular OR severe PMS OR PCOS)
            {
                id: 'cycleLength',
                question: 'How long is your typical menstrual cycle?',
                type: 'single',
                options: ['<24 days', '25–32 days', '33+ days', 'Not sure'],
                conditional: { dependsOn: 'periodsRegular', value: 'No — irregular or skipped periods' },
            },
            {
                id: 'pmsSymptoms',
                question: 'Which PMS symptoms affect you most? (Select all that apply)',
                type: 'multi',
                options: ['Mood swings', 'Cramps', 'Acne around cycle', 'Bloating', 'Low energy'],
                conditional: { dependsOn: 'pmsSeverity', value: ['Moderate', 'Severe'] },
            },
            // Male questions
            {
                id: 'maleHormonalSymptoms',
                question: 'Which of these do you experience? (Select all that apply)',
                type: 'multi',
                options: [
                    'Lower morning energy than before',
                    'Reduced stamina during the day or workouts',
                    'Slower strength or muscle recovery',
                    'Decreased confidence in sexual performance',
                    'None of these',
                ],
                conditional: { dependsOn: 'gender', value: 'Male' },
            },
            // Male dynamic follow-ups (shown if any male hormonal symptom selected)
            {
                id: 'hormonalChangeDuration',
                question: 'How long have you been noticing this change?',
                type: 'single',
                options: ['<3 months', '3–6 months', '>6 months', 'Not sure'],
                conditional: { dependsOn: 'maleHormonalSymptoms', value: '__any_concern__' },
            },
            {
                id: 'morningErections',
                question: 'Do you experience morning erections regularly?',
                type: 'single',
                options: ['Yes', 'Sometimes', 'Rarely'],
                conditional: {
                    dependsOn: 'maleHormonalSymptoms',
                    value: ['Decreased confidence in sexual performance'],
                },
            },
            {
                id: 'sexualDrive',
                question: 'How would you describe your sexual drive?',
                type: 'single',
                options: ['Low', 'Moderate', 'Normal'],
                conditional: {
                    dependsOn: 'maleHormonalSymptoms',
                    value: ['Decreased confidence in sexual performance'],
                },
            },
        ],
        microPrompt: 'Your hormonal profile heavily influences your nutrient needs.',
    },

    // Screen 12: Diet & Nutrition — feeds MLI, GSI, Nutrient Resilience
    {
        id: 'diet',
        title: 'Diet & Nutrition',
        questions: [
            {
                id: 'dietType',
                question: 'What best describes your daily diet?',
                type: 'single',
                options: [
                    'Vegetarian (no meat, fish, or eggs)',
                    'Eggetarian (vegetarian + eggs)',
                    'Non-Vegetarian',
                    'Vegan (no animal products)',
                ],
            },
            {
                id: 'fruitsVegsFrequency',
                question: 'How often do you eat fruits and vegetables?',
                type: 'single',
                options: ['Rarely', '1–2 servings a day', '3–4 servings a day', 'More than 4 servings a day'],
            },
            {
                id: 'waterLitresPerDay',
                question: 'How much plain water do you drink daily?',
                type: 'single',
                options: ['Less than 1 litre', '1–2 litres', 'More than 2 litres'],
            },
            {
                id: 'fishFrequency',
                question: 'How often do you eat fish or seafood?',
                type: 'single',
                options: [
                    'Never or rarely (less than once a month)',
                    'Once or twice a month',
                    '1–2 times a week',
                    '3 or more times a week',
                ],
                conditional: { dependsOn: 'dietType', value: 'Non-Vegetarian' },
            },
        ],
        microPrompt: 'Your diet directly impacts how well your body absorbs nutrients.',
    },

    // Screen 13: Activity & Exercise — feeds MLI
    {
        id: 'activity',
        title: 'Activity & Exercise',
        questions: [
            {
                id: 'dailyActivityLevel',
                question: 'How active are you during the day?',
                type: 'single',
                options: [
                    'Sedentary (mostly sitting all day)',
                    'Lightly active (some walking/movement)',
                    'Moderately active',
                    'Very active (physical job or high movement)',
                ],
            },
            {
                id: 'exerciseType',
                question: 'Do you exercise daily?',
                type: 'single',
                options: ['Yes — strength training', 'Yes — cardio', 'Yes — both', 'No'],
            },
            {
                id: 'exerciseDaysPerWeek',
                question: 'How many days per week do you exercise?',
                type: 'single',
                options: ['0 days', '1–2 days', '3–4 days', '5 or more days'],
                conditional: {
                    dependsOn: 'exerciseType',
                    value: ['Yes — strength training', 'Yes — cardio', 'Yes — both'],
                },
            },
        ],
        microPrompt: 'Movement levels influence energy, recovery and nutrient depletion.',
    },

    // Screen 14: Daily Habits & Environment — feeds MLI, ILI
    {
        id: 'habits',
        title: 'Daily Habits & Environment',
        questions: [
            {
                id: 'hoursSittingDaily',
                question: 'How many hours do you sit daily?',
                type: 'single',
                options: ['Less than 4 hours', '4–6 hours', '6–8 hours', 'More than 8 hours'],
            },
            {
                id: 'smokingStatus',
                question: 'Do you smoke?',
                type: 'single',
                options: ["No — I don't smoke", 'Occasionally (a few times a month)', 'Weekly (a few times a week)', 'Daily or almost daily'],
            },
            {
                id: 'appetite',
                question: 'How is your appetite usually?',
                type: 'single',
                options: ['Low', 'Normal', 'High'],
            },
            {
                id: 'sunExposure',
                question: 'How much time do you spend in sunlight daily?',
                type: 'single',
                options: ['Less than 15 minutes', '15–30 minutes', '30–60 minutes', 'More than 1 hour'],
            },
            {
                id: 'caffeinePerDay',
                question: 'How many cups of tea or coffee do you have daily?',
                type: 'single',
                options: ['0–1 cups', '2–3 cups', '4–5 cups', 'More than 5 cups'],
            },
            {
                id: 'alcoholFrequency',
                question: 'How often do you drink alcohol?',
                type: 'single',
                options: ['Never', 'Rarely (a few times a month)', '1–2 times a week', '3–4 times a week', 'Daily or 5+ times a week'],
            },
        ],
        microPrompt: 'Small daily patterns strongly influence metabolism, sleep and nutrient needs.',
    },

    // Screen 15: Medical Conditions
    {
        id: 'medical',
        title: 'Medical Conditions',
        questions: [
            {
                id: 'diagnosedConditions',
                question: 'Have you been diagnosed with any of these? (Select all that apply)',
                type: 'multi',
                options: [
                    'Thyroid (Hypo / Hyper)',
                    'Diabetes / Prediabetes',
                    'PCOS',
                    'Sexual performance concerns',
                    'Hypertension (High BP)',
                    'High Cholesterol',
                    'Fatty Liver / NAFLD',
                    'Chronic Kidney Disease (CKD)',
                    'Vitamin D Deficiency (diagnosed)',
                    'Iron Deficiency / Anemia',
                    'Anxiety Disorder / Panic Episodes',
                    'None of the above',
                    'Other',
                ],
            },
            {
                id: 'diagnosedOtherDetails',
                question: 'Please specify the condition (when you selected Other)',
                type: 'text',
                placeholder: 'Enter diagnosis or condition name',
                conditional: { dependsOn: 'diagnosedConditions', value: '__includes_other__' },
            },
            {
                id: 'conditionDuration',
                question: 'How long have you had this condition?',
                type: 'single',
                options: ['<6 months', '6–12 months', '1–3 years', '>3 years', 'Not sure'],
                conditional: { dependsOn: 'diagnosedConditions', value: '__any_condition__' },
            },
            {
                id: 'medicationForCondition',
                question: 'Are you taking medication for this?',
                type: 'single',
                options: ['Yes', 'No'],
                conditional: { dependsOn: 'diagnosedConditions', value: '__any_condition__' },
            },
            {
                id: 'medicationDetails',
                question: 'Please specify the medication name and dosage',
                type: 'text',
                placeholder: 'e.g. Thyronorm 50mcg',
                conditional: { dependsOn: 'medicationForCondition', value: 'Yes' },
            },
        ],
        microPrompt: 'This helps us build a safe plan that works with your current medication.',
    },

    // Screen 16: Medications & Safety
    {
        id: 'medications',
        title: 'Medications & Safety',
        questions: [
            {
                id: 'takingAnticoagulants',
                question: 'Are you taking any blood-thinning medication?',
                type: 'single',
                options: ['Yes — I take a blood-thinning medication', 'No'],
                microPrompt: 'Examples: Warfarin, Clopidogrel, Aspirin (cardiac prevention).',
            },
            {
                id: 'antibioticsLast6Months',
                question: 'Have you taken antibiotics in the past 6 months?',
                type: 'single',
                options: ['Yes', 'No'],
            },
            {
                id: 'takingSupplements',
                question: 'Are you currently taking any supplements?',
                type: 'single',
                options: ['Yes, regularly', 'Yes, occasionally', 'No'],
            },
            {
                id: 'currentSupplements',
                question: 'Which supplements are you currently taking? (Select all that apply)',
                type: 'multi',
                options: [
                    'Multivitamin',
                    'Omega-3 / Fish Oil',
                    'Vitamin D',
                    'Magnesium',
                    'B-Complex',
                    'Biotin / Hair supplements',
                    'Probiotics',
                    'Protein Powder',
                    'Collagen',
                    'Creatine',
                    'Ashwagandha or other herbal supplements',
                    'Iron',
                    'Calcium',
                    'Other',
                ],
                conditional: { dependsOn: 'takingSupplements', value: ['Yes, regularly', 'Yes, occasionally'] },
            },
            {
                id: 'currentSupplementsOtherDetails',
                question: 'Please specify the supplement name (when you selected Other)',
                type: 'text',
                placeholder: 'Enter supplement name',
                conditional: { dependsOn: 'currentSupplements', value: '__includes_other__' },
            },
            {
                id: 'knownAllergies',
                question: 'Do you have any known allergies?',
                type: 'single',
                options: ['Yes', 'No'],
            },
            {
                id: 'allergyDetails',
                question: 'Please describe your allergies',
                type: 'text',
                placeholder: 'e.g. Shellfish, Soy, Gluten',
                conditional: { dependsOn: 'knownAllergies', value: 'Yes' },
            },
        ],
        microPrompt: 'This helps us build a safe plan that works with your current medication.',
    },

    // Screen 17: Supplement Preferences — feeds CLS
    {
        id: 'preferences',
        title: 'Your Supplement Preferences',
        questions: [
            {
                id: 'tabletTolerance',
                question: 'How comfortable are you with taking supplement tablets or capsules daily?',
                type: 'single',
                options: [
                    "I'm fine with whatever — more is fine if it works",
                    'I prefer 4–6 tablets — manageable',
                    'I want minimal — 1 to 3 tablets max',
                ],
            },
            {
                id: 'preferredTiming',
                question: 'When do you prefer to take supplements?',
                type: 'single',
                options: ['Morning', 'Evening', 'Split — morning and evening', 'No preference'],
            },
        ],
        microPrompt: 'Your preferences shape a routine you will actually stick to.',
    },
];

/** Top progress bar: 6 master parts (UVERAA Master Questionnaire v2). Order is fixed. */
export const QUIZ_MASTER_GROUP_LABELS = [
    'Profile',
    'Vitality',
    'Body Symptoms',
    'Hormonal Health',
    'Lifestyle & Nutrition',
    'Health Background',
] as const;

const SCREEN_ID_TO_MASTER_GROUP_INDEX: Record<string, number> = {
    profile: 0,
    goal: 0,
    energy: 1,
    sleep: 1,
    stress: 1,
    gut: 2,
    skin_hair: 2,
    immunity: 2,
    hormonal: 3,
    diet: 4,
    activity: 4,
    habits: 4,
    medical: 5,
    medications: 5,
    preferences: 5,
};

/** Which master group (0–5) the current screen belongs to — drives the 6-step top progress. */
export function getQuizMasterGroupIndex(screenId: string): number {
    return SCREEN_ID_TO_MASTER_GROUP_INDEX[screenId] ?? 0;
}
