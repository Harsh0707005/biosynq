import { NextRequest, NextResponse } from 'next/server';
import { calculateAllScores } from '@/lib/scoring/calculateScores';
import { detectDeficiencies } from '@/lib/deficiency/detectDeficiencies';

export async function POST(req: NextRequest) {
    try {
        const { responses } = await req.json();

        if (!responses || typeof responses !== 'object') {
            return NextResponse.json({ error: 'Invalid responses data' }, { status: 400 });
        }

        // Format responses for calculation
        const formattedResponses: Record<string, any> = { ...responses };

        // Ensure we have gender and goal (with fallbacks)
        if (!formattedResponses['gender']) {
            formattedResponses['gender'] = 'Other';
        }

        let goal = 'Overall Wellness';
        if (formattedResponses['goals'] && typeof formattedResponses['goals'] === 'object') {
            const goalsData = formattedResponses['goals'] as { primary_goals?: string[]; secondary_goals?: string[] };
            if (goalsData.primary_goals && goalsData.primary_goals.length > 0) {
                goal = goalsData.primary_goals[0];
            }
        } else if (formattedResponses['primary_goal']) {
            goal = formattedResponses['primary_goal'] as string;
        }

        formattedResponses['primary_goal'] = goal;

        // Calculate scores
        const scores = calculateAllScores(formattedResponses);

        // Detect deficiencies
        const deficiencies = detectDeficiencies(formattedResponses, scores);

        // Format preview data
        // Get top 2 deficiencies, prioritizing Vitamin D and Magnesium
        const topDeficiencies = deficiencies
            .sort((a, b) => {
                // Prioritize Vitamin D and Magnesium
                if (a.name === 'Vitamin D') return -1;
                if (b.name === 'Vitamin D') return 1;
                if (a.name === 'Magnesium') return -1;
                if (b.name === 'Magnesium') return 1;
                return 0;
            })
            .slice(0, 2)
            .map(d => ({
                name: d.name,
                status: d.severity === 'high' ? 'Possible deficiency' : 
                       d.severity === 'moderate' ? 'Moderate signs' : 
                       'Low signs'
            }));

        // Ensure we have at least 2 deficiencies (fallback if none detected)
        while (topDeficiencies.length < 2) {
            if (topDeficiencies.length === 0 || !topDeficiencies.find(d => d.name === 'Vitamin D')) {
                topDeficiencies.push({ name: 'Vitamin D', status: 'Possible deficiency' });
            }
            if (topDeficiencies.length < 2 && !topDeficiencies.find(d => d.name === 'Magnesium')) {
                topDeficiencies.push({ name: 'Magnesium', status: 'Moderate signs' });
            }
            if (topDeficiencies.length < 2) {
                break; // Prevent infinite loop
            }
        }

        const preview = {
            deficiencies: topDeficiencies,
            scores: {
                energy: {
                    value: scores.energyScore,
                    label: scores.energyScore < 50 ? 'Needs improvement' : 
                           scores.energyScore < 70 ? 'Moderate' : 
                           'Good'
                },
                sleep: {
                    value: scores.sleepScore,
                    label: scores.sleepScore < 50 ? 'Needs improvement' : 
                           scores.sleepScore < 70 ? 'Moderate' : 
                           'Good'
                },
                gut: {
                    value: scores.gutScore,
                    label: scores.gutScore < 50 ? 'Needs improvement' : 
                           scores.gutScore < 70 ? 'Moderate' : 
                           'Good'
                }
            },
            plan: '30-day pack preview'
        };

        return NextResponse.json({ preview });
    } catch (error) {
        console.error('Error generating preview:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

