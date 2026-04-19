# **UVERAA ACTIVE USER WHATSAPP MESSAGING RULEBOOK**
## **Daily Engagement, Medicine Reminders, Meal Suggestions & Compliance Tracking**

**Version**: 1.0  
**Effective**: April 20, 2026 (Post-Purchase, Active Users)  
**Scope**: Days 1–90 (entire first cycle)  
**Platforms**: WhatsApp Business API + Manual backup

---

## **SECTION 1: ARCHITECTURE OVERVIEW**

### **Message Flow Diagram**

```
USER TIMELINE:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

7:00 AM  → MORNING MEDICINE REMINDER
           + Meal suggestion (breakfast timing)
           + "What to AVOID today"

12:30 PM → MID-DAY CHECK-IN (optional, engagement-based)
           + Lunch suggestion
           + Water intake reminder

6:00 PM  → EVENING REMINDER
           + Dinner suggestion
           + Evening medicine reminder (if applicable)

9:00 PM  → MEDICINE COMPLIANCE CONFIRMATION
           + "Did you take all 3 sachets today?"
           + If YES: celebrate + move on
           + If NO: troubleshoot + offer support
           + If MISSED PREVIOUS DAYS: ask for backlog

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

## **SECTION 2: USER PROFILE PARAMETERS**

### **Data Pulled from IPD for Personalization**

```json
{
  "user_id": "UV-2026-0002",
  "name": "Neha",
  "diet_type": "Vegetarian",
  "primary_goal": "Skin/Hair/Nails",
  "secondary_goal": "Energy & Focus",
  
  "medicine_stack": [
    {
      "name": "Vitamin D3 4000 IU + K2",
      "timing": "morning_with_breakfast",
      "frequency": "daily",
      "form": "sachet"
    },
    {
      "name": "Methylcobalamin 1000 mcg + B-Complex",
      "timing": "morning_with_breakfast",
      "frequency": "daily",
      "form": "sachet"
    },
    {
      "name": "Omega-3 2000mg + Curcumin 500mg",
      "timing": "evening_with_dinner",
      "frequency": "daily",
      "form": "sachet"
    }
  ],
  
  "lifestyle_data": {
    "sleep_hours": "5-6",
    "exercise_frequency": "5+ days/week",
    "meal_regularity": "regular",
    "breakfast_time": "7:30-8:00 AM",
    "lunch_time": "12:30-1:00 PM",
    "dinner_time": "7:00-7:30 PM",
    "water_intake_target": "2.5-3L"
  },
  
  "medical_profile": {
    "critical_deficiency": "Vitamin D (8.35 ng/mL)",
    "secondary_deficiency": "B12 (219 pg/mL)",
    "dietary_concern": "Vegetarian - low heme iron",
    "hs_crp": 1.09,
    "hdl": 36,
    "ldl": 124,
    "contraindications": "None"
  },
  
  "engagement_preferences": {
    "message_frequency": "2-3 per day",
    "preferred_time": "morning + evening",
    "photo_preference": "weekly",
    "engagement_style": "educational + supportive"
  }
}
```

---

## **SECTION 3: DAILY MESSAGE SEQUENCE**

### **MESSAGE TYPE 1: 7:00 AM MORNING MEDICINE REMINDER**

**Trigger**: Every day at 7:00 AM (user timezone)

**Personalization Variables**:
- {name} = user name
- {breakfast_time} = user's typical breakfast time
- {medicine_morning_1} = first morning medicine
- {medicine_morning_2} = second morning medicine
- {meal_suggestion} = personalized breakfast recommendation
- {what_to_avoid} = daily dietary advisory

**Template**:

```
Good morning, {name}! ☀️

**TODAY'S MEDICINE SCHEDULE:**

🕖 MORNING (with breakfast around {breakfast_time}):
  ✓ {medicine_morning_1}
  ✓ {medicine_morning_2}

📋 Today's breakfast goal:
{meal_suggestion}

❌ AVOID today:
{what_to_avoid}

💧 Don't forget: 2.5–3L water throughout the day

Take a moment. You've got this. 💚

Reply "Done" when you've taken your morning medicines.
```

---

### **MESSAGE TYPE 2: MEAL SUGGESTIONS (Dynamic, Breakfast)**

**Trigger**: 7:00 AM with morning medicine reminder (integrated)

**Personalization Logic**:

```python
IF diet_type == "Vegetarian" THEN:
  breakfast_options = [
    "Paneer paratha + Greek yogurt (high protein)",
    "Oats with milk + almonds (fiber + absorption)",
    "Chickpea salad + whole wheat bread",
    "Masala dosa + sambar (iron + vitamin C)"
  ]
  
IF primary_goal == "Skin/Hair/Nails" THEN:
  add_biotin_note = "Include nuts for biotin"
  add_b12_note = "Pair with B12 medicine for better absorption"
  
IF deficiency_type == "Vitamin_D" THEN:
  add_fat_note = "Take with fat-containing meal (oil, ghee, yogurt)"

IF exercise_frequency >= "5 days/week" THEN:
  add_protein_note = "Aim for 15-20g protein at breakfast for post-workout recovery"
```

**Template**:

```
**BREAKFAST SUGGESTION** 🥗

{meal_suggestion_1}

Why: {nutritional_reason}

{meal_suggestion_2} (alternative)

✅ PRO TIP: 
{personalized_tip}

Your medicines absorb best with this type of meal!
```

**Example for Neha** (Vegetarian, Skin/Hair/Nails goal, D3 deficiency, high exercise):

```
**BREAKFAST SUGGESTION** 🥗

Paneer paratha + Greek yogurt + almonds

Why: High protein (supports hair strength), 
contains fat (optimal for D3 absorption), 
almonds provide biotin (nail health)

Alternative: Oats with milk, honey, and walnuts

✅ PRO TIP:
Eat within 15 min of taking your D3 + B12 sachets.
The healthy fat in paneer & yogurt improves absorption.
You're fueling your body for great skin, nails & energy!
```

---

### **MESSAGE TYPE 3: DAILY DIETARY ADVISORY (What to Avoid)**

**Trigger**: 7:00 AM with morning reminder (integrated)

**Personalization Logic**:

```python
what_to_avoid = []

IF deficiency_type == "Vitamin_D" THEN:
  add "Don't skip breakfast (medicine needs food)"
  add "Avoid high-sugar breakfast (blood sugar spike)"

IF hs_crp > 1.0 THEN:
  add "Limit refined carbs today (inflammation)"
  add "Skip sugary snacks (CRP increases)"

IF hdl < 40 THEN:
  add "Go easy on butter/ghee (use oil instead)"
  add "Skip processed foods (HDL needs whole foods)"

IF diet_type == "Vegetarian" AND secondary_deficiency == "B12" THEN:
  add "Don't take B12 with excessive coffee (interferes)"

IF exercise_frequency >= "5 days/week" AND primary_goal == "Skin/Hair/Nails" THEN:
  add "Post-workout: Eat protein within 30 min (hair growth + recovery)"

IF sleep_hours < "6" THEN:
  add "Skip caffeine after 3 PM (sleep priority)"
```

**Template**:

```
❌ AVOID TODAY:

{avoid_1}
→ {reason_1}

{avoid_2}
→ {reason_2}

{avoid_3}
→ {reason_3}

Small choices compound. You've got this. 💚
```

**Example for Neha**:

```
❌ AVOID TODAY:

1. Skipping breakfast (your D3 needs food)
   → Empty stomach = poor medicine absorption

2. Sugary snacks (inflammation + lipid issues)
   → Your hs-CRP is already 1.09, let's keep it down

3. Coffee within 2 hours of B12
   → Caffeine interferes with B12 absorption

4. Sitting >2 hours without movement
   → You're active (5+ days/week), keep momentum!

Small choices compound. You've got this. 💚
```

---

### **MESSAGE TYPE 4: 12:30 PM MIDDAY CHECK-IN (Optional, Engagement-Based)**

**Trigger**: 12:30 PM (only if user has been consistently engaging, compliance ≥85%)

**Purpose**: Light touchpoint, lunch suggestion, water check

**Template**:

```
Quick check-in! 🌤️

**LUNCH GOAL:**
{lunch_suggestion}

**WATER CHECK:**
Have you had 750mL of water so far? ☑️
(Target: 2.5–3L by evening)

How's your energy today? (1–10)
```

**Example for Neha**:

```
Quick check-in! 🌤️

**LUNCH GOAL:**
Dal + brown rice + leafy greens + lemon juice
(Iron from dal + greens, Vitamin C from lemon = better absorption)

**WATER CHECK:**
Have you had 750mL of water so far? ☑️
(Target: 2.5–3L by evening)

How's your energy today? (1–10)
```

**Decision Logic**:

```python
IF compliance_this_month >= 85% AND engagement_score >= 7 THEN:
  send_midday_checkin = True
  
IF compliance_this_month < 70% THEN:
  send_midday_checkin = False
  (focus on core messages instead)
```

---

### **MESSAGE TYPE 5: 6:00 PM EVENING REMINDER**

**Trigger**: 6:00 PM daily

**Includes**: Dinner suggestion + evening medicine (if applicable) + prep for next day

**Template**:

```
Evening time! 🌅

**DINNER SUGGESTION:**
{dinner_suggestion}

**EVENING MEDICINE TIMING:**
{evening_medicine_schedule}

**DINNER TIPS:**
{personalized_dinner_tip}

See you at 9 PM for compliance check-in. 💚
```

**Example for Neha** (Omega-3 + Curcumin evening medicine):

```
Evening time! 🌅

**DINNER SUGGESTION:**
Chickpea curry + roti + salad with lemon dressing
(Curcumin absorbs best with healthy fats in curry)

**EVENING MEDICINE TIMING:**
Take your Omega-3 + Curcumin sachet with dinner 
(around 7:00-7:30 PM)

**DINNER TIPS:**
Include some oil/ghee in your curry—it helps 
Curcumin and Omega-3 absorption. Win-win!

See you at 9 PM for compliance check-in. 💚
```

---

### **MESSAGE TYPE 6: 9:00 PM MEDICINE COMPLIANCE CONFIRMATION**

**Trigger**: 9:00 PM daily

**Purpose**: Verify all medicines taken, track compliance, recover missed days

**Template (Primary)**:

```
Evening check-in! 📋

**Did you take all your medicines today?**

✅ YES, all 3 sachets taken
❌ NO, I missed some
🤔 CONFUSED about timing

Reply with the emoji above.
```

---

### **RESPONSE HANDLER 1: User Replies "✅ YES"**

**Logic**:

```python
IF response == "YES" THEN:
  compliance_today = "taken"
  update_dashboard(user_id, date, "100%")
  
  # Check for missed previous days
  IF any_missed_days_this_month > 0 THEN:
    send_message_type = "BACKLOG_RECOVERY"
  ELSE:
    send_message_type = "CELEBRATION"
```

**Message Template (Celebration)**:

```
🎉 FANTASTIC, {name}!

You've taken all your medicines today.

That's {compliance_streak} days in a row! 

This consistency is exactly what builds results.
By Day 30, you'll FEEL the transformation.

Sleep well. See you tomorrow! 💚
```

**Example for Neha** (Day 8, 7-day streak):

```
🎉 FANTASTIC, Neha!

You've taken all 3 sachets today.

That's 7 DAYS IN A ROW! 🔥

This consistency is exactly what builds 
results. Your D3 stores are rebuilding, 
B12 is accumulating, Omega-3 is 
inflammatory-modulating.

By Day 30, you'll FEEL the transformation.

Sleep well. See you tomorrow! 💚
```

---

### **RESPONSE HANDLER 2: User Replies "❌ NO"**

**Logic**:

```python
IF response == "NO" THEN:
  compliance_today = "missed"
  update_dashboard(user_id, date, "0%")
  
  send_troubleshooting_message()
  send_backlog_recovery_message() # for previous days
```

**Message Template (Troubleshooting)**:

```
No worries, {name}. This happens. 💚

**Why did you miss today?**

⏰ Forgot timing
🤢 GI discomfort
😴 Too busy/forgot
🤔 Didn't understand how to take
Other

Reply with the reason so we can help.
```

**Example for Neha**:

```
No worries, Neha. This happens. 💚

**Why did you miss today?**

⏰ Forgot timing
🤢 GI discomfort
😴 Too busy/forgot
🤔 Didn't understand how to take them
Other (tell me)

Reply so we can solve it together!
```

**Sub-Response Logic** (based on reason):

```python
IF reason == "Forgot timing" THEN:
  send_habit_stacking_message()
  offer_phone_alarm_setup()
  
IF reason == "GI discomfort" THEN:
  send_tolerance_troubleshooting()
  offer_dosage_adjustment()
  
IF reason == "Too busy/forgot" THEN:
  send_habit_stacking_message()
  offer_simplified_timing()
  
IF reason == "Don't understand" THEN:
  resend_day_1_protocol_with_visuals()
  offer_video_call_walkthrough()
```

---

### **RESPONSE HANDLER 3: User Replies "🤔 CONFUSED"**

**Logic**:

```python
IF response == "CONFUSED" THEN:
  send_clarification_video()
  OR offer_live_support()
  compliance_today = "pending_clarification"
```

**Message Template**:

```
No problem! Let me clarify. 💚

**Can you tell me which part is confusing?**

🕖 What time to take them
💊 How many sachets/tablets
🍽️ What to eat with them
🌍 Which medicine is which
Other

Then I'll send a super clear explanation 
(or we can do a quick call if easier).
```

---

## **SECTION 4: MISSED DAY RECOVERY SYSTEM**

### **The Problem**
Users miss updating on medicine for Days 1–5 (busy onboarding phase). By Day 7, they may forget if they took medicines on Days 2 & 3. Need to recover this data without being pushy.

### **Recovery Logic**

```python
ON day_N_compliance_check():
  
  # Check if any previous days (this month) are marked "unknown"
  missed_days = [d for d in previous_7_days 
                 if compliance[d] == "unknown"]
  
  IF len(missed_days) > 0 AND user_response == "YES" THEN:
    # User is compliant today, so ask about previous days
    send_backlog_recovery_message(missed_days)
    
  IF len(missed_days) > 0 AND user_response == "NO" THEN:
    # User missed today, ask about backlog after troubleshooting
    wait_for_troubleshooting_response()
    THEN send_backlog_recovery_message(missed_days)
```

### **Backlog Recovery Message Template**

**Timing**: Sent at 9:15 PM (after compliance check)

**Message**:

```
Quick question, {name}! 📅

I noticed I don't have compliance data for 
a couple of earlier days.

**Did you take your medicines on these days?**

📅 Day {N}: YES / NO / Not sure
📅 Day {N+1}: YES / NO / Not sure
📅 Day {N+2}: YES / NO / Not sure

Just trying to keep your dashboard accurate 
(no judgment if you missed—life happens!)

Reply when you get a chance. 💚
```

**Example for Neha** (Day 7, missed Days 2 & 3 updates):

```
Quick question, Neha! 📅

I noticed I don't have compliance data for 
a couple of earlier days.

**Did you take your medicines on these days?**

📅 Day 2: YES / NO / Not sure
📅 Day 3: YES / NO / Not sure

Just trying to keep your dashboard accurate 
(no judgment if you missed—life happens!)

Reply when you get a chance. 💚
```

**Response Handler**:

```python
IF user_responds_to_backlog THEN:
  update_compliance_history(missed_days, responses)
  send_encouragement_message()
  
  # Recalculate compliance % with complete data
  compliance_week_1 = calculate_compliance(week_1)
  send_week_1_summary(compliance_week_1)
```

**Encouragement Message Post-Backlog**:

```
Thanks for the update! 📊

Looking at your Week 1 compliance: {compliance_percent}%

That's {compliance_assessment}!

{next_action}

Keep the momentum going. 💚
```

**Logic for Assessment**:

```python
IF compliance >= 95% THEN:
  assessment = "EXCELLENT. You're locked in."
  next_action = "By Day 30, your body will show noticeable changes."
  
IF compliance 85-94% THEN:
  assessment = "REALLY GOOD. Almost perfect consistency."
  next_action = "Those few missed days are normal. Don't stress it."
  
IF compliance 70-84% THEN:
  assessment = "SOLID. You're on track."
  next_action = "Try habit stacking (tie meds to breakfast/dinner) for Week 2."
  
IF compliance < 70% THEN:
  assessment = "FAIR. Let's improve Week 2."
  next_action = "Should we simplify your schedule or find a better reminder time?"
```

---

## **SECTION 5: MEAL RECOMMENDATION ENGINE**

### **Meal Database by Diet Type**

**FOR VEGETARIAN USERS** (like Neha):

#### **Breakfast Options** (7:30–8:00 AM)

```python
breakfasts_vegetarian = {
  
  "paneer_paratha": {
    "description": "Paneer paratha + Greek yogurt + almonds",
    "protein_g": 18,
    "fat_g": 14,
    "fiber_g": 4,
    "why": "High protein + healthy fats (D3 absorption) + biotin",
    "goal_match": ["Skin/Hair/Nails", "Energy"],
    "medicine_match": ["D3", "B12"]
  },
  
  "oats_milk_nuts": {
    "description": "Oats with milk, honey, and almonds",
    "protein_g": 12,
    "fat_g": 10,
    "fiber_g": 5,
    "why": "Soluble fiber + bioavailable protein + B-complex friendly",
    "goal_match": ["Energy", "Metabolic Health"],
    "medicine_match": ["D3", "B12"]
  },
  
  "chickpea_salad": {
    "description": "Chickpea salad + whole wheat toast + olive oil",
    "protein_g": 14,
    "fat_g": 8,
    "fiber_g": 6,
    "why": "Plant-based protein + iron + healthy fats",
    "goal_match": ["Energy", "Skin/Hair/Nails"],
    "medicine_match": ["D3", "B12"]
  },
  
  "masala_dosa": {
    "description": "Masala dosa + sambar + coconut chutney",
    "protein_g": 8,
    "fat_g": 6,
    "fiber_g": 4,
    "why": "South Indian staple, coconut oil aids D3 absorption",
    "goal_match": ["Energy"],
    "medicine_match": ["D3"]
  },
  
  "paneer_toast": {
    "description": "Paneer scramble with whole wheat toast + butter",
    "protein_g": 16,
    "fat_g": 12,
    "fiber_g": 3,
    "why": "Quick, high protein, fat for D3 absorption",
    "goal_match": ["Skin/Hair/Nails", "Energy"],
    "medicine_match": ["D3", "B12"]
  }
}
```

#### **Lunch Options** (12:30–1:00 PM)

```python
lunches_vegetarian = {
  
  "dal_rice_greens": {
    "description": "Lentil dal + brown rice + spinach + lemon juice",
    "protein_g": 14,
    "iron_mg": 4.2,
    "vitamin_c_mg": 18,
    "why": "Iron from lentils + spinach, Vitamin C from lemon enhances absorption",
    "goal_match": ["Energy", "Skin/Hair/Nails"],
    "medicine_match": ["B12 synergy"]
  },
  
  "chickpea_curry": {
    "description": "Chickpea curry + roti + cucumber salad",
    "protein_g": 12,
    "fat_g": 8,
    "fiber_g": 7,
    "why": "Plant protein + fiber, oil aids nutrient absorption",
    "goal_match": ["Energy", "Metabolic"],
    "medicine_match": ["Omega-3 synergy"]
  },
  
  "veggie_paneer": {
    "description": "Paneer with mixed vegetables + whole wheat roti",
    "protein_g": 18,
    "fat_g": 10,
    "calcium_mg": 220,
    "why": "High protein + calcium (K2 synergy)",
    "goal_match": ["Skin/Hair/Nails"],
    "medicine_match": ["D3 + K2"]
  },
  
  "moong_sprouts": {
    "description": "Moong sprout salad + feta + nuts + olive oil dressing",
    "protein_g": 10,
    "vitamin_k_mcg": 45,
    "biotin_mcg": 35,
    "why": "Sprouts have biotin, K2-adjacent compounds",
    "goal_match": ["Skin/Hair/Nails"],
    "medicine_match": ["D3 + K2"]
  }
}
```

#### **Dinner Options** (7:00–7:30 PM)

```python
dinners_vegetarian = {
  
  "chickpea_curry": {
    "description": "Chickpea curry + ghee + whole wheat roti",
    "protein_g": 12,
    "fat_g": 10,
    "curcumin_synergy": True,
    "why": "Healthy fats (ghee) boost Curcumin absorption",
    "goal_match": ["Energy", "Inflammation"],
    "medicine_match": ["Omega-3 + Curcumin"]
  },
  
  "mixed_veg_paneer": {
    "description": "Mixed vegetables with paneer + rice + oil",
    "protein_g": 16,
    "fat_g": 12,
    "omega_synergy": True,
    "why": "Diverse nutrients, oil base for Omega-3 + Curcumin",
    "goal_match": ["Skin/Hair/Nails", "Energy"],
    "medicine_match": ["Omega-3 + Curcumin"]
  },
  
  "dal_roti": {
    "description": "Dal + brown rice + seasonal vegetable + lemon",
    "protein_g": 12,
    "fiber_g": 6,
    "iron_mg": 3.5,
    "why": "Plant-based protein, iron, light digestion before bed",
    "goal_match": ["Energy"],
    "medicine_match": ["General health"]
  },
  
  "tofu_curry": {
    "description": "Tofu curry with coconut milk + turmeric + roti",
    "protein_g": 14,
    "fat_g": 11,
    "turmeric_synergy": True,
    "why": "Turmeric + coconut oil synergizes with Curcumin medicine",
    "goal_match": ["Energy", "Inflammation"],
    "medicine_match": ["Omega-3 + Curcumin"]
  }
}
```

### **Meal Selection Logic**

```python
def select_meal(meal_type, user_profile):
  """
  meal_type: "breakfast" | "lunch" | "dinner"
  user_profile: {diet_type, primary_goal, medicine_stack, deficiency, exercise_freq}
  """
  
  # Step 1: Filter by diet type
  available_meals = meals[user_profile.diet_type][meal_type]
  
  # Step 2: Filter by medicine match
  medicine_ids = [m.id for m in user_profile.medicine_stack]
  meals_matching_medicine = [
    m for m in available_meals 
    if any(med_id in m.medicine_match for med_id in medicine_ids)
  ]
  
  # Step 3: Filter by goal match
  meals_matching_goal = [
    m for m in meals_matching_medicine 
    if any(goal in m.goal_match for goal in [user_profile.primary_goal, user_profile.secondary_goal])
  ]
  
  # Step 4: Rotate (don't suggest same meal every day)
  yesterday_meal = get_yesterday_meal(user_profile.id, meal_type)
  meals_available = [m for m in meals_matching_goal if m != yesterday_meal]
  
  # Step 5: Rank by synergy with medicines
  ranked = rank_by_absorption_synergy(meals_available, user_profile.medicine_stack)
  
  # Step 6: Return top 2 (primary + alternative)
  return ranked[:2]
```

**Example Selection for Neha** (Vegetarian, D3 + B12 + Omega-3, Skin/Hair/Nails goal, Day 8):

```
Yesterday's breakfast: paneer_paratha
Available options (matching D3 + B12, Skin/Hair/Nails goal):
1. oats_milk_nuts (Score: 9.2/10 - fiber + biotin excellent)
2. chickpea_salad (Score: 8.9/10 - iron + protein good)
3. paneer_toast (Score: 8.7/10 - would repeat, skip)

Selected: oats_milk_nuts (primary), chickpea_salad (alternative)
```

---

## **SECTION 6: WHAT TO AVOID LOGIC**

### **Avoid Rules Engine**

```python
what_to_avoid = []

# Rule 1: Medicine absorption
IF medicine_contains("D3") THEN:
  add("Don't skip meals (D3 needs fat for absorption)")
  add("Avoid high-sugar breakfast (blood sugar spike interferes)")

# Rule 2: Deficiency-specific
IF critical_deficiency == "Vitamin_D" THEN:
  add("Don't skip breakfast or dinner (medicine timing critical)")
  add("Avoid prolonged sitting (no vitamin D synthesis, exercise important)")

IF critical_deficiency == "B12" AND diet_type == "Vegetarian" THEN:
  add("Don't drink coffee 2 hours before/after B12 (interferes with absorption)")
  add("Avoid processed foods (low in natural B12)")

# Rule 3: Inflammation control
IF hs_crp > 1.0 THEN:
  add("Limit refined carbs today (inflammation spike)")
  add("Skip sugary snacks (CRP increases with sugar)")
  add("Go easy on deep-fried foods (inflammatory)")

# Rule 4: Lipid management
IF hdl < 40 OR ldl > 120 THEN:
  add("Skip excess butter/ghee (saturated fats)")
  add("Avoid processed oils (trans fats)")
  add("Go easy on fried foods (increases LDL)")

# Rule 5: Exercise synergy
IF exercise_freq >= "5 days/week" THEN:
  add("Post-workout: Eat protein within 30 min (recovery + hair growth)")
  add("Avoid prolonged fasting post-workout (nutrient absorption window)")

# Rule 6: Sleep protection
IF sleep_hours < "6" THEN:
  add("Skip caffeine after 3 PM (sleep optimization)")
  add("Avoid heavy meals 2 hours before bed (digestion interferes)")

# Rule 7: Goal-specific
IF primary_goal == "Skin/Hair/Nails" THEN:
  add("Avoid excess sugar (collagen degradation)")
  add("Limit alcohol (dehydration)")
  add("Don't skip water (hydration = skin quality)")

return shuffle(what_to_avoid)[:3-4]  # Show 3-4 most relevant
```

**Example for Neha** (Day 8):

```python
what_to_avoid = []

add("Don't skip breakfast (D3 needs fat for absorption)")  # D3 rule
add("Avoid coffee 2 hours before/after B12 (interferes)")  # B12 + Vegetarian rule
add("Limit refined carbs (inflammation control, hs-CRP)")  # CRP rule
add("Post-workout: Eat protein within 30 min")  # Exercise synergy

return what_to_avoid  # All 4 are relevant
```

---

## **SECTION 7: PERSONALIZED MEAL TIMING**

### **Optimal Medicine + Meal Timing**

```python
medicine_timing_rules = {
  
  "Vitamin_D3_K2": {
    "optimal_meal": "breakfast_with_healthy_fat",
    "timing": "Take AFTER breakfast starts (within 15 min)",
    "why": "D3 is fat-soluble, K2 enhances absorption",
    "food_requirement": ["paneer", "yogurt", "ghee", "oil", "nuts"],
    "avoid": ["empty_stomach", "low_fat_meal"],
    "user_message": "Take your D3+K2 WITH breakfast, not before. The fat in paneer/yogurt helps absorption."
  },
  
  "Methylcobalamin_BComplex": {
    "optimal_meal": "breakfast",
    "timing": "Take WITH breakfast (same time)",
    "why": "B12 absorbs best with food, avoids nausea",
    "avoid_with": ["coffee", "high_heat_cooking"],
    "user_message": "Take your B12+B-Complex WITH your breakfast. Avoid coffee for 2 hours after."
  },
  
  "Omega3_Curcumin": {
    "optimal_meal": "dinner_with_healthy_fat",
    "timing": "Take WITH dinner (oil/ghee in food)",
    "why": "Curcumin absorption is oil-dependent, Omega-3 with dinner aids sleep",
    "food_requirement": ["cooked_in_oil", "ghee", "coconut_milk"],
    "avoid": ["raw_salad", "low_fat_meal"],
    "user_message": "Take your Omega-3+Curcumin WITH dinner—ideally something cooked in oil/ghee. Cold food = poor absorption."
  }
}
```

---

## **SECTION 8: ENGAGEMENT SCORING & FREQUENCY ADAPTATION**

### **Dynamic Message Frequency Based on Engagement**

```python
engagement_score = calculate_engagement(user_id, days_active=7)

"""
Engagement Score = (Compliance % × 0.4) + (Response Rate × 0.3) + (Photo Submission × 0.2) + (Goal Progress × 0.1)
"""

IF engagement_score >= 8.5 THEN:
  # User is highly engaged, send more educational messages
  send_daily_messages = [
    morning_medicine_reminder,
    breakfast_suggestion,
    what_to_avoid,
    midday_checkin,  # ← Added
    evening_reminder,
    dinner_suggestion,  # ← Enhanced
    evening_medicine_reminder,
    compliance_confirmation,
    weekly_science_deep_dive  # ← Added
  ]
  
ELIF engagement_score >= 7.0 THEN:
  # User is moderately engaged, balanced approach
  send_daily_messages = [
    morning_medicine_reminder,
    breakfast_suggestion,
    what_to_avoid,
    # skip midday checkin
    evening_reminder,
    # skip extra dinner detail
    compliance_confirmation
  ]
  
ELSE:  # engagement_score < 7.0
  # User is struggling, simplify to essentials
  send_daily_messages = [
    morning_medicine_reminder,  # ← Just the reminder
    compliance_confirmation  # ← Just the confirmation
  ]
  send_support_offer = True
  # Offer: "Should we simplify? Do a phone call?"
```

---

## **SECTION 9: REMINDER PUSH NOTIFICATIONS**

### **Push Notification Timing** (if enabled separately from WhatsApp)

```
7:00 AM  → 🔔 "Morning medicine time! Remember: D3+B12 with breakfast"
9:00 AM  → 💬 (WhatsApp) Morning message with meal suggestion
12:30 PM → 🔔 "Lunch soon? Suggested: Dal + rice + greens + lemon"
6:00 PM  → 💬 (WhatsApp) Evening message with dinner suggestion
8:00 PM  → 🔔 "Reminder: Omega-3+Curcumin with dinner (soon)"
9:00 PM  → 💬 (WhatsApp) "Did you take all medicines today? ✅/❌"
```

**Push Notification Rules**:

```python
IF user_opted_in_push_notifications THEN:
  send_push = True
ELSE:
  send_push = False
  rely_on_whatsapp_only = True

# Optional: Send push only for MISSED medicine
IF compliance_check_response == "NO" THEN:
  send_push_next_day = True  # "Don't forget today!"
```

---

## **SECTION 10: WEEKLY SUMMARY REPORT**

### **Sunday Evening Summary** (7:00 PM every Sunday)

**Trigger**: Every Sunday at 7:00 PM

**Template**:

```
📊 WEEK {WEEK_NUMBER} COMPLIANCE REPORT

{name}, here's how your week looked:

**COMPLIANCE:**
✅ Days taken: {compliance_percent}%
🎯 Your target: 90%+
📈 Trend: {trend_arrow} [better/same/worse]

**INSIGHTS:**
• {insight_1}
• {insight_2}
• {insight_3}

**NEXT WEEK FOCUS:**
{next_week_action}

You're doing great. Keep going. 💚

[View Full Dashboard] [Message Support]
```

**Example for Neha** (Week 1):

```
📊 WEEK 1 COMPLIANCE REPORT

Neha, here's how your week looked:

**COMPLIANCE:**
✅ Days taken: 93%
🎯 Your target: 90%+
📈 Trend: ↗️ Strong start!

**INSIGHTS:**
• You nailed morning consistency (100%)
• Slight slip on Day 4 evening (Omega-3)
• Water intake ramped up this week 🎉

**NEXT WEEK FOCUS:**
Keep the momentum! We're approaching the 
energy & clarity breakthrough window (Days 8-14).

You're doing amazing. Keep going. 💚

[View Full Dashboard] [Message Support]
```

**Report Data Calculation**:

```python
week_start = monday
week_end = sunday

compliance_rate = (days_medicine_taken / 7) × 100
trend = compliance_week_n vs compliance_week_n-1

insights = [
  morning_vs_evening_compliance,
  water_intake_progress,
  biggest_challenge_this_week,
  positive_behavior_change
]
```

---

## **SECTION 11: INTEGRATION WITH IPD DATA**

### **Fields from IPD Used for Personalization**

```json
{
  "breakfast_time": "from_lifestyle_data.breakfast_time",
  "lunch_time": "from_lifestyle_data.lunch_time",
  "dinner_time": "from_lifestyle_data.dinner_time",
  
  "medicine_stack": "from_supplements[].name, .timing, .frequency",
  
  "deficiency_type": "from_biomarkers[].status if 'deficiency'",
  "critical_priority": "from_biomarkers[0-2]",
  
  "diet_type": "from_user_profile.dietType",
  "primary_goal": "from_user_profile.primaryGoal",
  
  "exercise_frequency": "from_lifestyle_data.exercise_freq",
  "sleep_hours": "from_lifestyle_data.sleepHrs",
  
  "tablet_tolerance": "from_user_profile.tabletTolerance",
  
  "hs_crp": "from_biomarkers.hs_crp.value",
  "hdl": "from_biomarkers.hdl.value",
  "ldl": "from_biomarkers.ldl.value"
}
```

---

## **SECTION 12: ERROR HANDLING & ESCALATION**

### **Edge Cases & Responses**

```python
# Case 1: User doesn't respond to compliance check (48 hours)
IF no_response_for_48_hours THEN:
  send_gentle_reminder = True
  message = "Neha, we notice you haven't confirmed your medicine intake. All good? Reply when you can."
  escalate_to_support = False

# Case 2: User reports consistent GI discomfort
IF gi_discomfort_reported_3_times_in_week THEN:
  escalate_to_doctor = True
  send_message = "Neha, we've noted your GI concerns. Let's get Dr. [Name] to review. Can we set up a quick call?"
  offer_dosage_adjustment = True

# Case 3: User compliance drops below 60%
IF compliance_avg_week < 60 THEN:
  send_support_offer = True
  message = "Neha, we notice you've had some challenges this week. What's going on? Can we simplify?"
  offer_alternatives = [
    "2-SKU simplified stack",
    "Different timing",
    "Bi-weekly support calls"
  ]

# Case 4: User misses 3 consecutive days
IF consecutive_missed_days >= 3 THEN:
  escalate_to_support = True
  founder_notification = True
  offer_pause_option = True
  message = "Neha, we want to help. Should we pause & restart? Or adjust the plan?"
```

---

## **SECTION 13: MESSAGE SCHEDULING SYSTEM**

### **Delivery Rules**

```python
# Respect user timezone
message_delivery_time = user_profile.timezone

# Avoid sending after 9:00 PM
IF current_hour > 21 THEN:
  defer_to_next_morning = True

# Don't send >2 messages within 30 minutes
IF last_message_sent_30_min_ago THEN:
  queue_message = True
  send_after_30_min_gap = True

# Skip messages if user is marked "on break"
IF user_status == "on_break" OR user_status == "paused" THEN:
  skip_all_messages = True
  except_escalation_messages = True

# High engagement users: Send all
IF engagement_score >= 8.5 THEN:
  send_all_messages = True

# Medium engagement: Send core messages
IF engagement_score 7.0-8.4 THEN:
  send_core_messages = [
    morning_reminder,
    evening_confirmation,
    weekly_summary
  ]

# Low engagement: Send essentials only
IF engagement_score < 7.0 THEN:
  send_essential_messages = [
    morning_reminder,
    evening_confirmation
  ]
```

---

## **SECTION 14: VERSION CONTROL & ROLLOUT**

### **Rollout Phases**

**Phase 1: Beta (April 20 – May 3, 2026)**
- First 10 users (founders, early advocates)
- Manual overrides (Prateek customizing messages)
- Daily feedback collection

**Phase 2: Expansion (May 4 – May 31, 2026)**
- 50 users total
- 80% automated, 20% customized
- A/B test message variants
- Optimize meal suggestions based on feedback

**Phase 3: Scale (June 1+, 2026)**
- 100+ users
- 95% automated, 5% escalation customization
- Full rulebook execution
- Data-driven optimization

---

## **SECTION 15: ANALYTICS & OPTIMIZATION**

### **Key Metrics to Track**

```python
metrics = {
  
  "compliance": {
    "daily_medicine_taken_percent": "% users who confirm 'YES'",
    "weekly_average": "rolling 7-day average",
    "cohort_retention": "% users active at Day 30/60/90"
  },
  
  "engagement": {
    "response_rate": "% users who reply to compliance check",
    "meal_suggestion_clicks": "% users engaging with meals",
    "midday_checkin_response": "% users responding to optional messages"
  },
  
  "messaging_performance": {
    "best_performing_message_type": "which message gets highest response",
    "optimal_send_time": "what time drives best engagement",
    "meal_suggestion_acceptance": "which meals users acknowledge"
  },
  
  "outcomes": {
    "day_30_photo_submission": "% users submitting baseline photos",
    "day_30_biomarker_retest": "% users retesting (Vitamin D, etc.)",
    "day_30_goal_progress": "self-reported progress on primary goal"
  }
}
```

### **Optimization Loop**

```
Week 1: Collect baseline
Week 2-3: Analyze patterns
Week 4: A/B test improvements
Week 5-8: Implement winners
Week 9-12: Measure impact at Day 30 check-in
```

---

## **APPENDIX A: MESSAGE EXAMPLE TIMELINE FOR Neha** (Days 1–7)

```
DAY 1, 7:00 AM:
"Good morning, Neha! ☀️

TODAY'S MEDICINE SCHEDULE:
🕖 MORNING (with breakfast ~7:30-8:00 AM):
  ✓ Vitamin D3 4000 IU + K2
  ✓ Methylcobalamin 1000 mcg + B-Complex

📋 Today's breakfast goal:
Paneer paratha + Greek yogurt + almonds
(High protein + healthy fats for D3 absorption)

❌ AVOID today:
1. Skipping breakfast (your D3 needs food)
2. Drinking coffee within 2 hours of B12
3. Empty stomach supplements

💧 Don't forget: 2.5–3L water throughout the day

Take a moment. You've got this. 💚

Reply 'Done' when you've taken your morning medicines."

---

DAY 1, 6:00 PM:
"Evening time! 🌅

DINNER SUGGESTION:
Chickpea curry + roti + salad with lemon dressing
(Healthy fats in curry help with evening medicine)

EVENING MEDICINE TIMING:
Take your Omega-3 + Curcumin sachet with dinner
(around 7:00-7:30 PM)

DINNER TIPS:
Include some oil/ghee in your curry—it helps 
Curcumin and Omega-3 absorption. Win-win!

See you at 9 PM for compliance check-in. 💚"

---

DAY 1, 9:00 PM:
"Evening check-in! 📋

DID YOU TAKE ALL YOUR MEDICINES TODAY?

✅ YES, all 3 sachets taken
❌ NO, I missed some
🤔 CONFUSED about timing

Reply with the emoji above."

---

[USER REPLIES: ✅]

"🎉 FANTASTIC, Neha!

You've taken all your medicines today.

This is Day 1 of transformation.
By Day 30, you'll FEEL the changes.

Sleep well. See you tomorrow! 💚"

---

DAY 2, 7:00 AM:
"Good morning, Neha! ☀️

TODAY'S MEDICINE SCHEDULE:
🕖 MORNING (with breakfast ~7:30-8:00 AM):
  ✓ Vitamin D3 4000 IU + K2
  ✓ Methylcobalamin 1000 mcg + B-Complex

📋 Today's breakfast goal:
Oats with milk, honey, and almonds
(Soluble fiber + biotin for hair strength)

❌ AVOID today:
1. Skipping breakfast
2. Coffee within 2 hours of B12
3. High-sugar breakfast (blood sugar spike)

💧 Water check: 2.5–3L today

Reply 'Done' when ready. 💚"

---

DAY 7, 7:00 PM (SUNDAY):
"📊 WEEK 1 COMPLIANCE REPORT

Neha, here's how your week looked:

COMPLIANCE:
✅ Days taken: 93%
🎯 Your target: 90%+
📈 Trend: ↗️ Strong start!

INSIGHTS:
• You nailed morning consistency (100%)
• Slight slip on Day 4 evening (recovered Day 5!)
• Water intake improved each day 🎉

NEXT WEEK FOCUS:
Keep the momentum! We're approaching the 
energy & clarity breakthrough window (Days 8-14).
You'll start FEELING the changes.

You're doing amazing. Keep going. 💚"
```

---

## **VERSION HISTORY**

| **Version** | **Date** | **Changes** |
|---|---|---|
| 1.0 | April 15, 2026 | Initial rulebook for Phase 1 launch |
| 1.1 | May 15, 2026 | Add A/B testing variants, optimize meal suggestions |
| 2.0 | June 15, 2026 | Full automation, remove manual overrides |

---

**This rulebook is the operational engine for daily user engagement, compliance tracking, and personalized health guidance at scale.**

**Ready to implement?**
