-- Which page an FAQ appears on. Everything that exists today is the landing page's.
ALTER TABLE "Faq" ADD COLUMN "placement" TEXT NOT NULL DEFAULT 'home';
CREATE INDEX "Faq_placement_order_idx" ON "Faq"("placement", "order");

-- The Contact page's quick answers, previously written into the page, now editable in the admin panel.
INSERT INTO "Faq" ("id", "question", "answer", "order", "isActive", "placement", "createdAt", "updatedAt") VALUES
('contact_faq_assessment', 'How long does the assessment take?', 'It comes in two short parts. The first, before you pay, takes a few minutes; the rest follows once your blood work is arranged. Your answers are saved as you go, so you can stop and carry on later.', 0, true, 'contact', NOW(), NOW()),
('contact_faq_plan', 'How do I get my personalised plan?', 'Once your blood work and answers are in, a doctor and a nutritionist review them together and release your plan. We tell you on WhatsApp and by email when it is ready to review.', 1, true, 'contact', NOW(), NOW()),
('contact_faq_clinical', 'Can I talk to the clinical team?', 'Yes. Message us on WhatsApp or write to us and say it is a clinical question. A doctor or nutritionist will answer.', 2, true, 'contact', NOW(), NOW()),
('contact_faq_diet', 'What if I have dietary restrictions or allergies?', 'The questionnaire asks about your diet, medicines and allergies, and your plan is built around them. Tell the team if anything changes.', 3, true, 'contact', NOW(), NOW()),
('contact_faq_progress', 'How do I follow my progress?', 'Your dashboard opens once your plan is released. It tracks your kit, your daily sachets and your results, and your clinical team checks in each month.', 4, true, 'contact', NOW(), NOW()),
('contact_faq_data', 'Is my health data safe?', 'Your reports and markers are visible only to you and your clinical team, and are never shared without your consent. Our privacy policy has the detail.', 5, true, 'contact', NOW(), NOW());
