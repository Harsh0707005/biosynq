// Quiz questions data for all screens

import { QuizScreen } from '../types/quiz';

export const QUIZ_SCREENS: QuizScreen[] = [
    // Screen 3: Profile
    {
        id: 'profile',
        title: 'Let\'s Start With Your Profile',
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
                options: ['Male', 'Female', 'Other'],
            },
            {
                id: 'whatsapp',
                question: 'WhatsApp Number',
                type: 'text',
                placeholder: 'Enter your WhatsApp number',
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
        ],
        microPrompt: 'Your biology changes with age, lifestyle & body composition — we factor all of that in.',
    },

    // Screen 4: Goal
    {
        id: 'goal',
        title: 'What\'s Your Primary Goal?',
        subtitle: 'Multiple goals? No problem. Your plan will adjust to balance them.',
        questions: [
            {
                id: 'goals',
                question: 'Select your goals',
                type: 'goals',
                options: [
                    'Improve Energy',
                    'Reduce Stress & Anxiety',
                    'Improve Sleep',
                    'Weight Loss / Metabolism',
                    'Muscle Gain / Strength',
                    'Gut Health',
                    'Skin & Hair Improvement',
                    'Immunity Boost',
                    'General Wellness',
                ],
            },
        ],
        microPrompt: 'Multiple goals? No problem. Your plan will adjust to balance them.',
    },

    // Screen 5: Energy Assessment
    {
        id: 'energy',
        title: 'Energy Assessment',
        questions: [
            {
                id: 'energy_levels',
                question: 'How are your energy levels during the day?',
                type: 'single',
                options: ['Very low', 'Low', 'Average', 'High'],
            },
            {
                id: 'energy_crashes',
                question: 'Do you feel mid-day energy crashes?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
            {
                id: 'wake_refreshed',
                question: 'Do you wake up refreshed?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
        ],
        microPrompt: 'Energy patterns reveal metabolic efficiency & nutrient gaps.',
    },

    // Screen 6: Sleep Assessment
    {
        id: 'sleep',
        title: 'Sleep Assessment',
        questions: [
            {
                id: 'sleep_hours',
                question: 'How many hours do you sleep on average?',
                type: 'single',
                options: ['Less than 5 hours', '5–6 hours', '6–7 hours', 'More than 7 hours'],
            },
            {
                id: 'sleep_quality',
                question: 'How would you rate your sleep quality?',
                type: 'single',
                options: ['Poor', 'Okay', 'Good'],
            },
            {
                id: 'trouble_falling_asleep',
                question: 'Do you usually have trouble falling asleep?',
                type: 'single',
                options: ['Yes', 'Sometimes', 'No'],
            },
            {
                id: 'wake_during_night',
                question: 'Do you wake up during the night?',
                type: 'single',
                options: ['Rarely', 'Sometimes', 'Often'],
            },
        ],
        microPrompt: 'Sleep quality is one of the strongest predictors of biological health.',
    },

    // Screen 7: Stress Assessment
    {
        id: 'stress',
        title: 'Stress Assessment',
        questions: [
            {
                id: 'stress_symptoms',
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
        ],
        microPrompt: 'Stress depletes key nutrients — identifying this early improves accuracy.',
    },

    // Screen 8: Gut Health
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
                id: 'acidity',
                question: 'Do you experience acidity or acid reflux?',
                type: 'single',
                options: ['Never', 'Sometimes', 'Often'],
            },
            {
                id: 'bowel_regularity',
                question: 'How regular are your motions?',
                type: 'single',
                options: ['Very regular', 'Sometimes irregular', 'Frequently irregular'],
            },
        ],
        microPrompt: 'Gut balance affects nutrient absorption — crucial for your personalized plan.',
    },

    // Screen 9: Skin & Hair
    {
        id: 'skin_hair',
        title: 'Skin & Hair Health',
        questions: [
            {
                id: 'hair_concerns',
                question: 'Let\'s understand your hair health (Select all that apply)',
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
                microPrompt: 'This helps us identify nutrient gaps linked to hair strength, growth, and scalp health.',
            },
            {
                id: 'skin_concerns',
                question: 'Let\'s understand your skin health (Select all that apply)',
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
                microPrompt: 'These signs help identify nutrient gaps related to skin glow, repair, inflammation & hydration. \nEx. Tired/lacking glow → Possible deficiency of B-complex, Vitamin C, sleep-related deficiencies',
            },
        ],
    },

    // Screen 10: Immunity
    {
        id: 'immunity',
        title: 'Immunity Assessment',
        questions: [
            {
                id: 'fall_sick_frequency',
                question: 'How often do you fall sick (cold, fever, throat, infections)?',
                type: 'single',
                options: ['Rarely', '1–2 times a year', '3–4 times a year', 'Very often'],
            },
            {
                id: 'seasonal_allergies',
                question: 'Do you have seasonal allergies?',
                type: 'single',
                options: ['Yes', 'No', 'Not sure'],
            },
        ],
        microPrompt: 'Low immunity is strongly linked to micronutrient imbalance.',
    },

    // Screen 11: Hormonal Balance
    {
        id: 'hormonal',
        title: 'Hormonal Balance',
        questions: [
            // Female questions
            {
                id: 'periods_regular',
                question: 'Are your periods regular?',
                type: 'single',
                options: ['Yes', 'No'],
                conditional: {
                    dependsOn: 'gender',
                    value: 'Female',
                },
            },
            {
                id: 'pms_symptoms',
                question: 'PMS symptoms?',
                type: 'single',
                options: ['Mild', 'Moderate', 'Severe', 'None'],
                conditional: {
                    dependsOn: 'gender',
                    value: 'Female',
                },
            },
            {
                id: 'pcos_diagnosed',
                question: 'Diagnosed with PCOS?',
                type: 'single',
                options: ['Yes', 'No'],
                conditional: {
                    dependsOn: 'gender',
                    value: 'Female',
                },
            },
            // Male questions
            {
                id: 'male_hormonal_symptoms',
                question: 'Which of these do you experience? (Select all that apply)',
                type: 'multi',
                options: [
                    'Lower morning energy than before',
                    'Reduced stamina during the day or workouts',
                    'Slower strength or muscle recovery',
                    'Decreased confidence in sexual performance',
                    'None of these',
                ],
                conditional: {
                    dependsOn: 'gender',
                    value: 'Male',
                },
            },
        ],
        microPrompt: 'Your hormonal profile heavily influences your nutrient needs.',
    },
];
