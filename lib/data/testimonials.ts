/**
 * Customer reviews, shown on the landing page and on /testimonials.
 *
 * One list so the two cannot disagree. `text` is exactly what the customer said; `noticed` and
 * `tags` only restate what that text says, so nothing on the page claims more than they did.
 */
export interface Testimonial {
    name: string;
    location: string;
    text: string;
    stars: number;
    /** One line on what they reported, taken from their own words. */
    noticed: string;
    /** The themes in what they said. */
    tags: string[];
}

export const TESTIMONIALS: Testimonial[] = [
    {
        name: 'Rahul M., 32',
        location: 'Delhi | Software Engineer',
        text: '"My energy stabilized in week 2. I wasn\'t expecting that. By Day 30, my sleep improved too. This isn\'t just supplements — it\'s actually personalized."',
        stars: 5,
        noticed: 'Steadier energy by week 2, better sleep by Day 30.',
        tags: ['Energy', 'Sleep', 'Personalised'],
    },
    {
        name: 'Nisha S., 28',
        location: 'Mumbai | Nutritionist',
        text: '"First time I\'ve seen my actual deficiencies in writing with clinical backing. Makes sense now. The sachet format made me actually consistent for once."',
        stars: 5,
        noticed: 'Her deficiencies in writing, with clinical backing, and finally consistent.',
        tags: ['Seeing her deficiencies', 'Consistency', 'Sachet format'],
    },
    {
        name: 'Dr. Priya K.',
        location: 'Bangalore | General Physician',
        text: '"I don\'t usually have much to say about supplements. This is the exception — the plan is built off actual blood work, a doctor signs off on it, and it gets refined every month instead of staying static."',
        stars: 5,
        noticed: 'A clinician on a plan built from blood work, signed off by a doctor, refined monthly.',
        tags: ['Clinician\'s view', 'Blood work first', 'Refined monthly'],
    },
    {
        name: 'Vikram J., 35',
        location: 'Bangalore | Fitness Coach',
        text: '"I actually take these. The sachet format is genius. No bottles, no confusion. Just take it and move on. Three months in and I haven\'t missed a day."',
        stars: 5,
        noticed: 'Three months in without missing a day.',
        tags: ['Consistency', 'Sachet format', 'Three months in'],
    },
];
