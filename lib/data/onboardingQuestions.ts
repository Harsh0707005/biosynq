export interface OnboardingQuestion {
    id: string;
    question: string;
    options: string[];
}

export const ONBOARDING_QUESTIONS: OnboardingQuestion[] = [
    {
        id: 'gender',
        question: 'What is your gender?',
        options: ['Male', 'Female', 'Other', 'Prefer not to say'],
    },
    {
        id: 'age',
        question: 'What is your age group?',
        options: ['18-25', '26-35', '36-45', '46-55', '56+'],
    },
    {
        id: 'healthConcern',
        question: 'What is your primary health concern?',
        options: ['General Wellness', 'Weight Management', 'Chronic Condition', 'Mental Health', 'Other'],
    },
    {
        id: 'medicalConditions',
        question: 'Do you have any existing medical conditions?',
        options: ['Diabetes', 'Hypertension', 'Heart Disease', 'Thyroid', 'None', 'Other'],
    },
    {
        id: 'medications',
        question: 'Are you currently taking any medications?',
        options: ['Yes', 'No'],
    },
    {
        id: 'healthRating',
        question: 'How would you rate your current health?',
        options: ['Excellent', 'Good', 'Fair', 'Poor'],
    },
    {
        id: 'exercise',
        question: 'How often do you exercise?',
        options: ['Daily', '3-4 times/week', '1-2 times/week', 'Rarely', 'Never'],
    },
    {
        id: 'diet',
        question: 'How would you describe your diet?',
        options: ['Very Healthy', 'Moderately Healthy', 'Average', 'Unhealthy'],
    },
    {
        id: 'lifestyle',
        question: 'Do you smoke or consume alcohol?',
        options: ['Neither', 'Smoke Only', 'Alcohol Only', 'Both'],
    },
    {
        id: 'goal',
        question: 'What is your primary goal with Biosynq?',
        options: ['Track Health', 'Get AI Insights', 'Upload Reports', 'Consult Doctors', 'All of the above'],
    },
];

export const ONBOARDING_QUESTION_MAP = ONBOARDING_QUESTIONS.reduce<Record<string, OnboardingQuestion>>((acc, question) => {
    acc[question.id] = question;
    return acc;
}, {});
