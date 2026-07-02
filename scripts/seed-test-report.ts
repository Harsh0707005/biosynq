import { prisma } from '../lib/prisma/db';

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run seeder in production. Set NODE_ENV!=production to proceed.');
    process.exit(1);
  }

  const PHONE = process.env.SEED_PHONE ?? '+919999999999';
  const NAME = process.env.SEED_NAME ?? 'Seed User';

  // Find or create a seed user
  let user = await prisma.user.findUnique({ where: { phoneNumber: PHONE } });
  if (!user) {
    user = await prisma.user.create({ data: { phoneNumber: PHONE, name: NAME } });
    console.log('Created user:', user.id);
  } else {
    console.log('Found user:', user.id);
  }

  // Create a test health report
  const report = await prisma.healthReport.create({
    data: {
      userId: user.id,
      reportType: 'TEST',
      energyScore: 72,
      sleepScore: 68,
      stressScore: 64,
      gutScore: 70,
      skinHairScore: 66,
      hormonalScore: 65,
      overallScore: 69,
      deficiencies: [
        { name: 'Vitamin D', severity: 'high', description: 'Low vitamin D levels' },
        { name: 'Iron', severity: 'medium', description: 'Low ferritin' },
      ],
      nutrientPlan: { notes: 'Test plan' },
      pdfUrl: null,
    },
  });

  console.log('Created HealthReport:', report.id);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seeder error:', err);
    process.exit(1);
  });
