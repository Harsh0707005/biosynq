# **UVERAA WHATSAPP CONVERSATIONAL AI RULEBOOK**
## **Free Text Handling, Query Processing & Escalation**

**Version**: 1.0 (Pre-Launch)  
**Effective**: April 20, 2026  
**Scope**: When users deviate from structured questionnaire (free text, questions, objections)  
**Purpose**: Seamless handling of off-script interactions while preserving data quality

---

## **SECTION 1: INTENT DETECTION FRAMEWORK**

### **Intent Classification System**

When user types anything other than the expected multiple-choice response, system detects intent:

```python
user_input = "I'm taking levothyroxine for my thyroid"

intent_detection():
  
  # Step 1: Keyword matching
  keywords = ["levothyroxine", "thyroid", "medication"]
  
  # Step 2: Intent classification
  intent = classify_intent(user_input, keywords)
  
  # Returns one of:
  
  INTENT_ANSWER = "User is answering the question (just in free text)"
  # Action: Extract answer → Save → Move to next Q
  
  INTENT_CLARIFICATION = "User asking for help understanding question"
  # Action: Explain Q → Offer options → Wait for response
  
  INTENT_OBJECTION = "User expressing doubt/concern"
  # Action: Address concern → Offer support → Continue
  
  INTENT_QUESTION = "User asking off-topic question"
  # Action: Answer Q → Redirect to questionnaire
  
  INTENT_COMPLAINT = "User reporting technical issue"
  # Action: Troubleshoot → Escalate if needed
  
  INTENT_OFF_TOPIC = "User chatting about unrelated things"
  # Action: Friendly redirect → Keep on track
```

---

## **SECTION 2: INTENT-SPECIFIC RESPONSE ROUTING**

### **INTENT 1: ANSWER (User responding, just in free text format)**

**Trigger**: User types answer instead of selecting option

**Example Scenario**:
```
SYSTEM: "Q7: Are you currently taking any prescription medications?
☐ Yes
☐ No
☐ Don't know

(Select 1–3 above)"

USER TYPES: "I'm taking levothyroxine for my thyroid and also taking vitamin D supplements"
```

**Detection Logic**:
```python
detect_answer_intent(user_input):
  
  # Keywords that indicate "answering the question"
  answer_keywords = [
    "taking", "don't take", "no medications", 
    "allergic to", "sensitive to", "i have",
    "i take", "my doctor prescribed"
  ]
  
  # Confidence score
  confidence = score_against_keywords(user_input, answer_keywords)
  
  if confidence > 0.75:
    return INTENT_ANSWER
```

**Response Logic**:
```python
on_answer_intent(user_input):
  
  # Step 1: Acknowledge
  send_message("✅ Got it!")
  
  # Step 2: Extract structured data
  extracted_data = extract_from_free_text(user_input)
  # Example output:
  # {
  #   "is_taking_meds": True,
  #   "medications": ["levothyroxine", "vitamin D supplements"],
  #   "medical_conditions": ["thyroid"]
  # }
  
  # Step 3: Save raw + extracted
  save_response(
    question_id="Q7",
    raw_response=user_input,
    extracted_answer=extracted_data,
    processing_confidence=0.92
  )
  
  # Step 4: Move to next question
  send_next_question()
```

**Response Message**:
```
✅ Got it!

So you're taking:
• Levothyroxine (thyroid medication)
• Vitamin D supplements

Both noted! 💚

Next question...
[Q8]
```

---

### **INTENT 2: CLARIFICATION (User confused about question)**

**Trigger**: User asking "What do you mean?" or getting confused

**Example Scenario**:
```
SYSTEM: "Q12: How's your sleep QUALITY?
1) Very poor (wake up groggy, multiple interruptions)
2) Poor (some interruptions, not well-rested)
3) Fair (okay, some grogginess)
4) Good (wake up mostly refreshed)
5) Excellent (deep, restorative sleep)

Reply with 1–5"

USER: "Is this about how many hours or how I feel when I wake up?"
```

**Detection Logic**:
```python
detect_clarification_intent(user_input):
  
  clarification_keywords = [
    "what do you mean", "confused", "can you explain",
    "what does", "don't understand", "is this about",
    "unclear", "what's the difference", "can you clarify"
  ]
  
  if any_keyword_in_input(user_input, clarification_keywords):
    return INTENT_CLARIFICATION
```

**Response Logic**:
```python
on_clarification_intent(user_input, question_id):
  
  # Step 1: Acknowledge confusion (don't make them feel bad)
  send_message("Good question! Let me clarify. 💬")
  
  # Step 2: Re-explain the question in simpler terms
  clarification = get_clarification_for_question(question_id)
  send_message(clarification)
  
  # Step 3: Provide examples
  examples = get_examples_for_question(question_id)
  send_message(examples)
  
  # Step 4: Offer support call if still confused
  if user_asked_twice_for_same_question:
    send_message("Still confused? I can call you to walk through it. 
                  Want to schedule? Or just give your best answer!")
  
  # Step 5: Wait for response (don't auto-move)
  mark_question_as_needs_clarification(question_id)
```

**Response Message** (example):
```
Good question! Let me clarify. 💬

This is about how you FEEL when you wake up, not how many hours you sleep.

Think about it:

VERY POOR: You wake up groggy no matter what. 
          Maybe you wake up 3–4 times a night.

FAIR: You feel okay. Maybe a bit groggy, but you wake up.

EXCELLENT: You feel energized. Deep sleep, no interruptions.

Now, when you wake up in the morning, how do you typically feel?

1) Very poor
2) Poor
3) Fair
4) Good
5) Excellent

Which one?
```

---

### **INTENT 3: OBJECTION (User expressing doubt/concern)**

**Trigger**: User questioning the value, privacy, or commitment

**Example Scenario**:
```
SYSTEM: "Q2: What's your primary goal with supplementation?"

USER: "Why does this matter? What are you going to do with my personal data?"
```

**Detection Logic**:
```python
detect_objection_intent(user_input):
  
  objection_keywords = [
    "why", "how is this", "privacy", "data", "safe",
    "concerned about", "worried about", "what about",
    "don't want", "uncomfortable", "too much info"
  ]
  
  if any_keyword_in_input(user_input, objection_keywords):
    return INTENT_OBJECTION
```

**Response Logic**:
```python
on_objection_intent(user_input, question_id):
  
  # Step 1: Acknowledge concern (don't dismiss)
  send_message("Great question! I want to address this. 💚")
  
  # Step 2: Classify type of objection
  objection_type = classify_objection(user_input)
  # Returns: PRIVACY, VALUE, TIME, COMMITMENT, OTHER
  
  # Step 3: Send relevant answer
  response = get_objection_response(objection_type)
  send_message(response)
  
  # Step 4: Offer escalation if needed
  if objection_severity == "HIGH":
    offer_founder_or_doctor_call()
  
  # Step 5: Return to question
  send_message("Now, back to the question... [Q2]")
```

**Response Messages**:

**If PRIVACY Objection**:
```
Great question! Your privacy is sacred. Here's how we protect it:

🔒 DATA SECURITY:
• Your blood work & health data = encrypted, stored securely
• Only our clinical team (Dr. [Name] + nutritionists) see it
• NOT shared with anyone without your permission
• NOT sold to 3rd parties (ever)

📋 COMPLIANCE:
• We follow HIPAA-equivalent standards
• Your data is deleted on request
• No ads, no selling, no BS

🏥 WHAT WE USE IT FOR:
• Create your personalized supplement plan
• Track your progress
• Adjust if needed
• That's it

Any other privacy questions? I can connect you with our doctor.

Otherwise, back to the questionnaire...
[Q2: What's your primary goal?]
```

**If VALUE Objection**:
```
Great question! "Why do you need all this info?"

Here's why:

Your supplement recommendation is PERSONALIZED.
That means we're not giving you a generic stack everyone takes.

Think of it like this:
❌ Random stack: Everyone gets D3 + B12 + Omega-3
✅ Personalized: You get D3 4000 IU (specific dose) + B12 
   (specific form) + Omega-3 (specific ratio)

The difference? 30% vs. 80% of users feel results.

To make this personalization, we need:
• Your blood work (shows deficiencies)
• Your lifestyle (shows what absorbs best)
• Your goals (shows what to prioritize)
• Your constraints (shows what you'll stick to)

Without all 3, we're guessing. With all 3, we're precise.

Make sense?

[Q2: What's your primary goal?]
```

---

### **INTENT 4: QUESTION (User asking off-topic question)**

**Trigger**: User asking about product, pricing, process, timing, etc.

**Example Scenario**:
```
SYSTEM: "Q5: What's your primary goal?"

USER: "How much will this cost me?"
```

**Detection Logic**:
```python
detect_question_intent(user_input):
  
  question_keywords = [
    "how much", "cost", "price", "when will i", "how long",
    "who are you", "what is uveraa", "how does it work",
    "how many days", "timeline", "warranty", "guarantee"
  ]
  
  if any_keyword_in_input(user_input, question_keywords):
    return INTENT_QUESTION
```

**Response Logic**:
```python
on_question_intent(user_input, question_id):
  
  # Step 1: Identify question type
  question_type = classify_question(user_input)
  # Returns: PRICING, TIMELINE, PROCESS, PRODUCT, GUARANTEE, OTHER
  
  # Step 2: Send FAQ answer
  faq_answer = get_faq_answer(question_type)
  send_message(faq_answer)
  
  # Step 3: Mark for follow-up if needed
  if question_indicates_hesitation():
    flag_for_support_followup()
  
  # Step 4: Redirect to questionnaire
  send_message("Thanks for asking! Now back to getting your personalized plan...
                [Q5]")
```

**Response Messages** (FAQ Answers):

**If PRICING Question**:
```
Great question! Here's the cost:

💰 MONTHLY COST: ₹2,850
(₹95/day, includes all 3 supplements + delivery)

🔄 COMMITMENT:
• No lock-in (you can pause/quit anytime)
• Month 1: ₹2,850 (test it out)
• Pricing: Same each month (no surprise hikes)

💳 PAYMENT OPTIONS:
• One-time: ₹2,850
• 2x split: ₹1,425 × 2
• Weekly: ₹950/week (most flexible)

✅ GUARANTEE:
• 30-day satisfaction guarantee (full refund if unhappy)
• So Month 1 is basically risk-free

Make sense? More questions about pricing?

[YES] [NO, LET'S CONTINUE]
```

**If TIMELINE Question**:
```
Great question! Here's the full timeline:

📅 TOTAL TIME: ~2 weeks from now to having your personalized plan

FAST PATH (you have blood work):
Day 0–1: Complete questionnaire
Day 1–3: Upload blood work
Day 3–5: IPD generated
Day 5+: You review & decide to buy

SLOW PATH (you need labs):
Day 0–1: Complete questionnaire
Day 1–2: Order blood work (₹999)
Day 3–10: Get blood sample collected + results back
Day 10–12: IPD generated
Day 12+: You review & decide to buy

⚡ FAST PATH = 5 days
📅 SLOW PATH = 12 days

Which applies to you? Do you have recent blood work?

[YES, I HAVE LABS] [NO, I NEED TO ORDER]
```

---

### **INTENT 5: COMPLAINT (User reporting technical issue)**

**Trigger**: "App not working", "Didn't receive message", "Can't click", etc.

**Example Scenario**:
```
USER: "The buttons aren't appearing for me. I just see text."
```

**Detection Logic**:
```python
detect_complaint_intent(user_input):
  
  complaint_keywords = [
    "not working", "error", "broken", "can't", "won't",
    "didn't receive", "didn't get", "issue", "problem",
    "button missing", "can't click", "glitch", "lag"
  ]
  
  if any_keyword_in_input(user_input, complaint_keywords):
    return INTENT_COMPLAINT
```

**Response Logic**:
```python
on_complaint_intent(user_input):
  
  # Step 1: Acknowledge & apologize
  send_message("Oh no! Let's fix this. 💚")
  
  # Step 2: Troubleshoot
  troubleshooting_steps = get_troubleshooting(user_input)
  send_message(troubleshooting_steps)
  
  # Step 3: If not resolved, escalate
  if not troubleshooting_successful:
    escalate_to_support()
    send_message("Our team will help you within 30 min. Hang tight!")
  
  # Step 4: Provide workaround
  workaround = get_workaround(complaint_type)
  send_message(workaround)
```

**Response Message**:
```
Oh no! Let's fix this. 💚

**TROUBLESHOOTING:**

1️⃣ Exit WhatsApp completely (swipe up)
2️⃣ Reopen WhatsApp
3️⃣ Come back to this chat
4️⃣ Buttons should appear now

Still not working?

📞 Escalating to our support team now.
They'll help within 30 min.

In the meantime, you can type your answer directly:
E.g., for the buttons, just type: "1" or "2" or "3"

Hang tight! 💚
```

---

### **INTENT 6: OFF-TOPIC (User chatting/not focused on questionnaire)**

**Trigger**: "How's your day?", irrelevant messages, emojis alone, etc.

**Example Scenario**:
```
SYSTEM: [Shows question options]

USER: "lol ok but how's your day going 😄"
```

**Detection Logic**:
```python
detect_off_topic_intent(user_input):
  
  # If input doesn't match any expected answer OR
  # matches none of the intent above
  
  relevance_score = score_relevance_to_question(user_input)
  
  if relevance_score < 0.3:
    return INTENT_OFF_TOPIC
```

**Response Logic**:
```python
on_off_topic_intent(user_input):
  
  # Step 1: Friendly redirect (don't be harsh)
  send_friendly_redirect()
  
  # Step 2: Remind of task
  send_message("Let's keep going with your questionnaire...")
  
  # Step 3: Resend current question
  resend_current_question()
```

**Response Message**:
```
Ha! I appreciate the vibe. 😄

But let me stay focused on getting your personalized plan ready.

Back to the question...

[Q15: Diet type?]
```

---

## **SECTION 3: DATA NORMALIZATION & SAVING**

### **How Free Text Responses Get Structured**

**Problem**: User says "I take levothyroxine for thyroid" but question asked "Yes/No"
**Solution**: Extract + Normalize → Save both raw + structured

```python
normalize_free_text_response(
  raw_input: str,
  question_id: str,
  expected_answer_type: str
) → normalized_response:
  
  # Step 1: Extract entities
  entities = extract_entities(raw_input)
  # Example: ["levothyroxine", "thyroid", "medication"]
  
  # Step 2: Map to question's expected format
  if question_expects_yes_no:
    normalized = "Yes" if "taking" in raw_input else "No"
  
  elif question_expects_multiple_choice:
    normalized = map_to_closest_option(raw_input)
  
  elif question_expects_text:
    normalized = clean_text(raw_input)
  
  # Step 3: Store both versions
  return {
    "question_id": question_id,
    "raw_response": raw_input,
    "normalized_response": normalized,
    "extracted_entities": entities,
    "confidence_score": 0.92,
    "processing_method": "NLP_extraction",
    "timestamp": datetime.now(),
    "requires_review": confidence_score < 0.8  # Flag for human review
  }
```

---

### **Data Storage Structure**

```json
{
  "user_id": "UV-2026-0002",
  "questionnaire_responses": [
    {
      "question_id": "Q1",
      "question_text": "What's your age?",
      "expected_type": "numeric",
      "response_type": "multiple_choice",
      
      "raw_response": "I'm 36 years old",
      "normalized_response": "36",
      "extracted_entities": ["36", "age", "years"],
      
      "confidence_score": 0.98,
      "processing_method": "direct_match",
      "requires_review": false,
      "timestamp": "2026-04-20T08:05:00Z",
      "status": "accepted"
    },
    {
      "question_id": "Q7",
      "question_text": "Are you taking medications?",
      "expected_type": "yes_no",
      "response_type": "multiple_choice",
      
      "raw_response": "I'm taking levothyroxine for my thyroid",
      "normalized_response": "Yes",
      "extracted_entities": ["levothyroxine", "thyroid"],
      
      "confidence_score": 0.92,
      "processing_method": "NLP_extraction",
      "requires_review": false,
      "additional_details": {
        "medications_identified": ["levothyroxine"],
        "conditions_identified": ["thyroid"]
      },
      "timestamp": "2026-04-20T08:15:00Z",
      "status": "accepted"
    },
    {
      "question_id": "Q12",
      "question_text": "How's your sleep quality?",
      "expected_type": "scale_1_5",
      "response_type": "clarification_required",
      
      "raw_response": "Is this about how many hours or how I feel?",
      "normalized_response": null,
      
      "confidence_score": 0.0,
      "processing_method": "clarification_sent",
      "requires_review": true,
      "status": "awaiting_clarification",
      "clarification_sent_timestamp": "2026-04-20T08:25:00Z",
      "clarification_message": "This is about how you FEEL when you wake up..."
    }
  ]
}
```

---

## **SECTION 4: IPD GENERATION FROM MIXED DATA**

### **How Normalized Data Feeds into IPD**

```python
generate_ipd_from_questionnaire(
  user_id: str,
  questionnaire_data: dict
) → ipd_document:
  
  # Step 1: Extract structured data (from normalized responses)
  structured_data = extract_structured_responses(questionnaire_data)
  # Includes all "accepted" or "normalized" responses
  
  # Step 2: Identify flagged responses (requires_review=True)
  flagged_responses = get_flagged_responses(questionnaire_data)
  # These were ambiguous or needed clarification
  
  # Step 3: If critical field is flagged, escalate or use best-guess
  for flagged in flagged_responses:
    if flagged.criticality == "HIGH":
      best_guess = get_best_guess_from_context(flagged)
      confidence = flagged.confidence_score
      ipd.add_note(f"Based on {confidence*100}% confidence: {best_guess}")
    else:
      # Non-critical field can be skipped or estimated
      pass
  
  # Step 4: Extract free text details (from raw responses)
  additional_details = extract_free_text_details(questionnaire_data)
  # E.g., "medications: levothyroxine" extracted from raw response
  
  # Step 5: Generate IPD with full data
  ipd = IPD_Generator.generate(
    user_profile=structured_data,
    additional_details=additional_details,
    biomarkers=user_blood_work,
    clinical_engine=uveraa
  )
  
  # Step 6: Add flags if data quality is low
  if overall_confidence < 0.85:
    ipd.add_warning("Data quality below threshold. Doctor review recommended.")
  
  return ipd
```

---

### **Critical vs. Non-Critical Fields**

```python
field_criticality = {
  
  # CRITICAL (IPD generation depends on this)
  "primary_goal": "HIGH",  # Changes entire supplement stack
  "medical_conditions": "HIGH",  # Safety-critical
  "current_medications": "HIGH",  # Drug interactions
  "allergies": "CRITICAL",  # Safety
  
  # IMPORTANT (Affects recommendations)
  "exercise_frequency": "MEDIUM",  # Affects dosing timing
  "diet_type": "MEDIUM",  # Affects meal pairing
  "sleep_hours": "MEDIUM",  # Affects timing
  
  # NICE-TO-HAVE (For personalization)
  "food_dislikes": "LOW",  # For meal suggestions only
  "engagement_preferences": "LOW",  # For messaging only
}

on_response_flagged(question_id, confidence_score):
  criticality = field_criticality.get(question_id)
  
  if criticality == "CRITICAL" and confidence_score < 0.7:
    escalate_to_doctor_for_manual_review()
  
  elif criticality == "HIGH" and confidence_score < 0.8:
    doctor_review_before_ipd_delivery()
  
  elif criticality == "MEDIUM" and confidence_score < 0.85:
    proceed_but_add_flag_to_ipd()
  
  else:
    proceed_with_estimation()
```

---

## **SECTION 5: CUSTOMER QUERY HANDLING (After Questionnaire)**

### **FAQ System**

When user asks questions AFTER completing questionnaire (during blood work stage, IPD review, pricing discussion):

```python
handle_customer_query(user_query: str):
  
  # Step 1: Classify question type
  query_type = classify_query(user_query)
  # Returns: FAQ, OBJECTION, COMPLAINT, ESCALATION_NEEDED
  
  # Step 2: Search FAQ database
  if query_type == FAQ:
    faq_answer = search_faq(user_query)
    
    if confidence > 0.85:
      send_faq_answer(faq_answer)
    else:
      escalate_to_support()
  
  # Step 3: If objection, handle with pre-defined scripts
  elif query_type == OBJECTION:
    objection_response = get_objection_handler(user_query)
    send_message(objection_response)
  
  # Step 4: If complaint, troubleshoot or escalate
  elif query_type == COMPLAINT:
    troubleshoot() OR escalate_to_support()
  
  # Step 5: If escalation needed, route to human
  else:
    escalate_to_support_team()
```

### **FAQ Database Structure**

```json
{
  "faqs": [
    {
      "id": "FAQ_001",
      "category": "PRICING",
      "question": "What's the total cost?",
      "keywords": ["cost", "price", "how much", "monthly"],
      "answer": "Your plan costs ₹2,850/month...",
      "follow_up": "Want payment plan options?",
      "frequency": "high"
    },
    {
      "id": "FAQ_002",
      "category": "SAFETY",
      "question": "Is this safe to take with my medications?",
      "keywords": ["safe", "side effects", "interactions", "medicine"],
      "answer": "We check all drug interactions...",
      "follow_up": "Should we escalate to doctor?",
      "frequency": "high"
    },
    {
      "id": "FAQ_003",
      "category": "TIMELINE",
      "question": "How long until I see results?",
      "keywords": ["results", "how long", "when", "timeline", "weeks"],
      "answer": "Week 1-2: Tolerance, Week 3-4: Energy shift...",
      "follow_up": null,
      "frequency": "high"
    }
    // ... 20+ more FAQs
  ]
}
```

---

## **SECTION 6: ESCALATION LOGIC**

### **When to Escalate to Human Support**

```python
escalation_triggers = {
  
  "IMMEDIATE_ESCALATION": {
    "medical_emergency": ["chest pain", "severe allergy", "hospital"],
    "safety_concerns": ["pregnancy concern", "breastfeeding Q", "infant"],
    "data_loss": ["didn't save", "lost response", "reset"],
    "authentication_issue": ["can't login", "account locked"]
    → Route: EMERGENCY_SUPPORT
  },
  
  "HIGH_PRIORITY_ESCALATION": {
    "drug_interaction_concern": user_asking_about_specific_med,
    "critical_field_low_confidence": confidence < 0.7 and critical=True,
    "repeated_clarification": user_asked_clarification_3+ times,
    "user_request_human": ["can i talk to someone", "call me"],
    "payment_objection": user_asking_about_payment_plan,
    "doubts_about_commitment": ["not sure", "hesitating", "unsure"]
    → Route: PRIORITY_SUPPORT
  },
  
  "STANDARD_ESCALATION": {
    "faq_confidence_low": confidence < 0.85 and not_in_faq,
    "non_critical_question": user_asking_niche_question,
    "feedback_positive": user_praising_or_suggesting,
    "feedback_negative": user_complaining_but_minor
    → Route: STANDARD_SUPPORT
  }
}

def evaluate_escalation_need(user_input, context):
  
  for severity, triggers in escalation_triggers.items():
    for trigger_type, keywords in triggers.items():
      if trigger_matches(user_input, keywords):
        return escalate(severity, trigger_type)
  
  return handle_with_bot()
```

---

### **Escalation Message Flow**

**When escalating to human:**

```
SYSTEM (to user):
"Thanks for your question! I'm routing you to our support team.

They'll get back to you within 30 min.

In the meantime, you can continue with the questionnaire or just wait.

Hang tight! 💚"

SYSTEM (internal, to support team):
{
  "escalation_id": "ESC-2026-0002-001",
  "user_id": "UV-2026-0002",
  "timestamp": "2026-04-20T08:45:00Z",
  "severity": "HIGH_PRIORITY",
  "reason": "Objection: Concerned about drug interactions",
  "user_query": "[exact user message]",
  "context": {
    "questionnaire_progress": "67% complete",
    "current_question": "Q12",
    "user_medical_profile": "[relevant details]"
  },
  "suggested_response": "[based on FAQ matching]",
  "notes": "User taking levothyroxine, ask about other meds"
}
```

---

### **Support Team Response SLA**

```
SEVERITY: IMMEDIATE
Response time: <5 min
Escalation: To doctor if needed
Example: Medical emergency, safety concern

SEVERITY: HIGH_PRIORITY  
Response time: <30 min
Example: Drug interaction question, objection handling

SEVERITY: STANDARD
Response time: <2 hours
Example: Non-critical question, feedback
```

---

## **SECTION 7: LOGGING & AUDIT TRAIL**

### **Everything Gets Logged**

```python
log_all_interactions(
  user_id: str,
  interaction: dict
):
  
  log_entry = {
    "timestamp": datetime.now(),
    "user_id": user_id,
    "message_type": interaction.type,  # question, answer, clarification, etc.
    "user_input": interaction.raw_input,
    "intent_detected": interaction.intent,
    "bot_response": interaction.response_sent,
    "data_saved": interaction.data_extracted,
    "escalation_triggered": interaction.escalated_flag,
    "confidence_scores": interaction.confidence,
    "processing_notes": interaction.notes
  }
  
  # Store in audit database
  audit_db.insert(log_entry)
  
  # For support: searchable by user_id, date, intent
  # For analytics: aggregated by intent, confidence, escalation
```

---

### **What Gets Logged**

```
User message type examples:

✅ ON-TOPIC ANSWER: User replied with expected format
   Logged: Raw response, normalized response, confidence, saved flag

✅ FREE TEXT ANSWER: User answered in free text format
   Logged: Raw text, extraction result, entity mapping, confidence

✅ CLARIFICATION REQUEST: User asked for explanation
   Logged: Clarification question, system response sent, user satisfaction

✅ OBJECTION: User expressed concern
   Logged: Objection type, response sent, escalation triggered

✅ QUERY: User asked off-topic question
   Logged: Query type, FAQ matched, FAQ confidence, response sent

✅ COMPLAINT: User reported issue
   Logged: Complaint type, troubleshooting steps, resolution

❌ OFF-TOPIC: User sent irrelevant message
   Logged: Input, redirect sent, user response
```

---

## **SECTION 8: RESPONSE TEMPLATES BY INTENT**

### **ANSWER (Free Text Response) - 3 Scenarios**

**Scenario 1: High Confidence Extraction (>0.9)**
```
USER TYPES: "I'm taking levothyroxine for my thyroid"
SYSTEM EXTRACTS: Medication = levothyroxine, Condition = thyroid
CONFIDENCE: 0.95

RESPONSE:
"✅ Got it!

So you're taking levothyroxine (for thyroid).

Noted! Any other medications?

[Q8: Other medications? Or None?]"

ACTION: Save response + move to next Q
```

**Scenario 2: Medium Confidence Extraction (0.7–0.9)**
```
USER TYPES: "Just taking some supplements but nothing serious"
SYSTEM EXTRACTS: Taking supplements = Yes, Specific meds = unclear
CONFIDENCE: 0.72

RESPONSE:
"✅ Got it—you're taking supplements.

Quick clarification: Which supplements? (Just so we know what you're already on)

E.g., "Vitamin D", "Multivitamin", "Protein powder", etc.
Or just "Don't remember the names" is fine too."

ACTION: Save + wait for clarification
```

**Scenario 3: Low Confidence Extraction (<0.7)**
```
USER TYPES: "Was on some stuff last year but stopped"
SYSTEM EXTRACTS: Uncertain about current status
CONFIDENCE: 0.55

RESPONSE:
"Just to be clear: Are you currently taking ANY medications or supplements right now?

☐ Yes (taking something now)
☐ No (not taking anything now)
☐ Unsure / Can't remember

Or just give your best guess! 💚"

ACTION: Flag for manual review + ask again with options
```

---

### **CLARIFICATION (User Confused) - 3 Scenarios**

**Scenario 1: Simple Clarification Needed**
```
USER: "What does 'sleep quality' mean?"

RESPONSE:
"Great question! 💬

Sleep QUALITY = How you FEEL when you wake up, not how many hours you sleep.

Think about it:

POOR sleep quality: Wake up groggy, tired, not refreshed
GOOD sleep quality: Wake up refreshed, energized

So even if you sleep 6 hours, if you wake up energized = GOOD quality.
And if you sleep 8 hours but wake up groggy = POOR quality.

Now, when you wake up, how do you typically feel?

1) Very poor (groggy, exhausted)
2) Poor
3) Fair (okay)
4) Good (mostly refreshed)
5) Excellent (energized)"

ACTION: Move to next Q after response
```

**Scenario 2: Complex Clarification + Offer Support Call**
```
USER: "I'm confused about what counts as 'exercise'. Is walking to the market exercise?"

RESPONSE:
"Great question! This is where it gets interesting. 💬

EXERCISE = Physical activity that raises your heart rate.

EXAMPLES THAT COUNT:
✅ Gym (weights, cardio machines)
✅ Running, cycling, sports
✅ Yoga, Pilates
✅ Brisk walking (fast-paced, sweating a bit)
✅ Dancing, aerobics

EXAMPLES THAT DON'T COUNT:
❌ Casual walking to the market (unless you're moving fast)
❌ Sitting or standing work
❌ Slow stretching

So it depends: Are you walking fast enough to feel your heart rate increase?
If yes = counts as exercise. If no = just moving around.

For your case, what kind of physical activity do you regularly do? 
(E.g., gym, running, sports, yoga, etc.)"

ACTION: If still confused after this → offer phone call
```

---

### **OBJECTION (User Expressing Concern) - 3 Scenarios**

**Scenario 1: Privacy Objection**
```
USER: "I'm concerned about sharing my health data. Who sees it?"

RESPONSE:
"Totally valid concern! Your privacy is our priority. 💚

Here's the truth:

🔒 WHO SEES YOUR DATA:
• Only our clinical team (Dr. [Name], nutritionists)
• NOT shared with anyone else
• NOT sold to 3rd parties
• NOT used for marketing

📋 HOW IT'S PROTECTED:
• Encrypted storage (bank-level security)
• You can request deletion anytime
• We comply with HIPAA standards

🏥 WHY WE NEED IT:
• To create YOUR personalized plan (not generic)
• To check drug-supplement interactions
• To track your progress
• That's it

Still concerned? I can connect you with our doctor to discuss. 

Or we can continue—you're in full control.

Ready?

[CONTINUE QUESTIONNAIRE] [TALK TO DOCTOR]"

ACTION: If user chooses doctor call, escalate
```

**Scenario 2: Value Objection**
```
USER: "Why do I need to answer all these personal questions? Just give me some supplements!"

RESPONSE:
"I get it—feels like a lot of questions! 💬

But here's why we ask:

❌ Generic supplement: Everyone gets the same stack
   Result: 30% feel something

✅ Personalized supplement: You get EXACTLY what your body needs
   Result: 80% feel noticeable changes

The difference? We analyze:
• Your blood work (shows what you're deficient in)
• Your lifestyle (shows what will actually absorb)
• Your goals (shows what to prioritize)

Without this intel, we're guessing.
WITH this intel, we're precise.

That precision is why 87% of users feel changes by Week 3.

Make sense? Just 10 more questions and we're done. 💪

[CONTINUE]"

ACTION: Continue questionnaire
```

---

### **QUESTION (Off-Topic) - 3 Scenarios**

**Scenario 1: Pricing Question**
```
USER: "How much is this going to cost me?"

RESPONSE (as shown in Section 2):
"Great question! Here's the cost: ₹2,850/month..."

ACTION: Answer FAQ + redirect
```

**Scenario 2: Timeline Question**
```
USER: "How long will this take? I'm busy."

RESPONSE:
"Totally understand! Quick timeline:

⏱️ QUESTIONNAIRE: ~30 min (you're doing it now, can pause/resume)

📦 BLOOD WORK: 5–7 days (you give sample, they test)

🧬 IPD GENERATION: 24–48 hours (we create your plan)

📅 TOTAL: 1–2 weeks

And you can do questionnaire in chunks (e.g., 5 min now, 5 min later).

How much time do you have right now?

[5 MIN] [15 MIN] [30 MIN] [CONTINUE AS IS]"

ACTION: Adjust questionnaire pace based on response
```

**Scenario 3: Product Question**
```
USER: "Do you ship internationally?"

RESPONSE:
"Great question! Right now we're India-only. 🇮🇳

But here's the thing: Our IPD generation requires:
• Blood work from Indian labs (Thyrocare integration)
• Meal suggestions based on Indian vegetarian/non-veg cuisines
• Pricing in INR

International shipping is complex, so we're staying focused on India for now.

If you're based in India, we're ready to serve you!

Ready to continue?

[YES, I'M IN INDIA] [NOT IN INDIA, MAYBE LATER]"

ACTION: If outside India, collect email for future notification
```

---

### **COMPLAINT (Technical Issue) - 2 Scenarios**

**Scenario 1: App/Button Not Working**
```
USER: "The buttons aren't showing for me"

RESPONSE:
"Oh no! Let's fix this. 💚

QUICK FIX:
1. Close WhatsApp completely
2. Reopen WhatsApp
3. Come back to this chat
4. Buttons should appear now

Still not working?

📞 I'm escalating to our tech team now.
They'll help within 30 min.

In the meantime, you can type your answer directly. Instead of clicking buttons, just type the number. E.g., type "3" instead of clicking option 3.

We'll fix this! 💚"

ACTION: Escalate if button refresh doesn't work
```

**Scenario 2: Message Not Delivered**
```
USER: "I answered the last question but didn't see a response"

RESPONSE:
"Sorry about that! Let me check. 💚

What was the question and your answer?

(I'll make sure it's recorded and we'll move forward)

Or, let me resend the current question..."

ACTION: Resend question or confirm response in database
```

---

## **SECTION 9: CONVERSATION FLOW EXAMPLES**

### **Example 1: User with Free Text Answer + Clarification**

```
SYSTEM: "Q7: Are you taking any medications?
☐ Yes
☐ No
☐ Don't know"

USER: "I'm on levothyroxine for thyroid but also taking some vitamin D myself"

SYSTEM (INTENT: ANSWER):
✅ Got it!

Medications noted:
• Levothyroxine (thyroid)
• Vitamin D (supplement)

Next question...

[Q8: Any family history of health issues?]

---

USER: "Is the vitamin D okay to take along with the supplements you're recommending?"

SYSTEM (INTENT: QUESTION):
Great question! Let me address that.

Yes, it's safe to continue vitamin D with our stack. In fact:
• Your vitamin D is low (from blood work)
• Our plan includes Vitamin D 4000 IU
• So we'll adjust your dose to optimize

No drug interactions with levothyroxine. ✅

Any other questions?

[NO, CONTINUE] [YES, HAVE MORE] [TALK TO DOCTOR]"

---

USER: "No, let's continue"

SYSTEM:
Perfect!

[Q8: Any family history...]
```

---

### **Example 2: User Low Confidence on Critical Field**

```
SYSTEM: "Q6: Do you have any ongoing medical conditions?
☐ Vitamin D Deficiency
☐ Anemia
☐ Thyroid Issues
☐ High Cholesterol
☐ None / Don't Know"

USER: "I think I might have some deficiency but not sure which"

SYSTEM (INTENT: ANSWER, CONFIDENCE: 0.65):
⚠️ Got it—you suspect a deficiency, but unsure which one.

Let me ask differently:

Have you recently had any of these?
• Fatigue / low energy
• Hair loss / brittle nails
• Mood changes / brain fog
• Weight gain / weight loss
• Other symptoms?

Just tell me what you've noticed, and we'll figure out the deficiency.

(We'll also test everything via blood work to confirm)"

---

USER: "Hair loss and fatigue mostly"

SYSTEM:
✅ Noted: Hair loss + fatigue (common signs of Vitamin D + B12 deficiency)

This is EXACTLY what we're designed to address. ✅

Don't worry—we'll test & optimize for both.

Next question...
[Q7: Current medications?]

---

[BACKEND: Flag this response as "MEDIUM_CONFIDENCE"
User guessed at medical condition. Will be validated via blood work.
IPD will note: "Based on symptoms, suspected D3+B12 deficiency. 
Blood work will confirm." No safety risk.]
```

---

## **SECTION 10: ANALYTICS & CONTINUOUS IMPROVEMENT**

### **Metrics to Track**

```python
questionnaire_analytics = {
  
  "intent_distribution": {
    "answer": "% of responses that are direct answers",
    "clarification": "% of users needing clarification",
    "objection": "% with concerns/objections",
    "question": "% asking off-topic questions",
    "complaint": "% technical issues"
  },
  
  "confidence_metrics": {
    "avg_confidence_per_question": "Which Q's get most varied confidence?",
    "low_confidence_questions": "Which Q's are confusing?",
    "high_confidence_questions": "Which Q's are clear?",
    "overall_questionnaire_confidence": "Data quality score"
  },
  
  "escalation_metrics": {
    "escalation_rate": "% of interactions escalated",
    "escalation_reason_breakdown": "What causes escalations?",
    "escalation_resolution_time": "How long to resolve?",
    "escalation_satisfaction": "Were users happy with resolution?"
  },
  
  "user_experience": {
    "average_time_per_question": "Pacing by question",
    "pause_resume_rate": "How often do users pause?",
    "retry_rate": "How many times do we ask same Q?",
    "abandonment_points": "Where do users drop off?",
    "completion_rate_by_path": "Website vs. WhatsApp completion"
  },
  
  "data_quality": {
    "responses_requiring_manual_review": "Flagged responses",
    "responses_with_conflicting_data": "User says 'no meds' but lists 3",
    "responses_with_extraction_errors": "NLP misclassifications"
  }
}
```

---

### **Continuous Improvement Loop**

```
WEEK 1: Identify issues
├─ Which intents are most common?
├─ Which Q's get most clarification requests?
├─ Which Q's have low confidence?
└─ Where do users escalate most?

WEEK 2: Hypothesis
├─ "Q12 (Sleep Quality) is confusing"
├─ "Users need examples for Q15 (Exercise)"
└─ "Objection about drug safety is most common"

WEEK 3: Action
├─ Improve Q12 wording + add examples
├─ Simplify Q15 language
├─ Create pre-emptive drug safety FAQ

WEEK 4: Measure
├─ Did Q12 clarification requests drop?
├─ Did Q15 get faster responses?
├─ Did drug safety objections decrease?
└─ What's the new confidence score?

ITERATE: Roll improvements into v1.1
```

---

## **SECTION 11: SYSTEM ARCHITECTURE (Tech Stack)**

### **Core Components Needed**

```
1. Intent Detection Engine
   ├─ NLP model (classify intent: answer, question, objection, etc.)
   └─ Keyword + semantic matching

2. Response Router
   ├─ Route by intent
   ├─ Send appropriate response template
   └─ Track what was sent

3. Data Extraction Engine
   ├─ Named entity recognition (extract "levothyroxine" from free text)
   ├─ Map to structured schema
   └─ Confidence scoring

4. FAQ Database + Search
   ├─ ~20–30 FAQs by category
   ├─ Semantic search (find FAQ that matches user Q)
   └─ Confidence threshold (if <0.85, escalate)

5. Escalation Router
   ├─ Evaluate escalation need
   ├─ Route to support team
   └─ Track escalation metadata

6. Audit Log Database
   ├─ Store all interactions
   ├─ Queryable by user_id, date, intent
   └─ Compliance logging

7. IPD Generator Integration
   ├─ Read normalized responses
   ├─ Handle "FLAGGED" responses gracefully
   └─ Add warnings/notes to IPD
```

---

## **SECTION 12: EDGE CASES & CORNER CASES**

### **Edge Case 1: User Changes Answer Mid-Questionnaire**

```
USER (Q2): "My goal is energy"
→ System saves response

USER (later, Q19): "Actually, my goal is skin/hair/nails, not energy"
→ User realizes they said wrong thing earlier

SYSTEM ACTION:
Detect this via conversation context.

RESPONSE:
"No problem! People often realize their real priority is different.

So your PRIMARY goal is: Skin/Hair/Nails ✨

Should we update your initial goal to match? (Just making sure we prioritize right)

[YES, UPDATE] [KEEP BOTH] [TALK TO DOCTOR]"

ACTION: Update primary goal, note the change in audit log
```

---

### **Edge Case 2: User Refuses to Answer a Question**

```
USER: "I don't want to answer the salary/income question"

SYSTEM ACTION:
Respect their privacy. Don't push.

RESPONSE:
"Totally understand—personal questions can feel invasive.

Here's the thing: That question was just to understand your lifestyle investment capacity.

But honestly? You don't have to answer if you're uncomfortable.

We can skip it—it's not critical for your personalized plan.

Ready to continue?

[YES, SKIP IT] [I'LL ANSWER] [CAN I EXPLAIN PRIVACY?]"

ACTION: Skip question, mark as "user_declined", move on
```

---

### **Edge Case 3: User Asking for Medical Advice**

```
USER: "Is my vitamin D level dangerous? My doctor says it's fine but..."

SYSTEM ACTION:
This is medical advice territory. Escalate.

RESPONSE:
"Great question, but I need to be honest: I can't give medical advice.

What I can do:
✅ Use your blood work to create a personalized supplement plan
✅ Have our doctor review if you're concerned
✅ Connect you with Dr. [Name] for medical questions

Want me to escalate this to Dr. [Name]?

[YES, CALL DOCTOR] [CONTINUE QUESTIONNAIRE] [TELL ME MORE]"

ACTION: Escalate to doctor
```

---

### **Edge Case 4: User Sharing Someone Else's Data**

```
USER: "Can I fill this for my mom?"

SYSTEM ACTION:
Each person needs their own questionnaire.

RESPONSE:
"I appreciate the thought! But each person's questionnaire is unique to them.

Here's why: Your mom's health profile, goals, lifestyle are different.

Best approach:
✅ Share your mom's WhatsApp number
✅ We'll send her a separate personalized link
✅ She fills her own questionnaire
✅ We create HER personalized plan

Want to share her number now, or finish yours first?

[SHARE MOM'S NUMBER] [FINISH MINE FIRST]"

ACTION: Create separate user account for mom
```

---

## **SECTION 13: VERSION CONTROL & ROLLOUT**

**Version 1.0 (Pre-Launch, April 20, 2026)**
- Basic intent detection (answer, question, clarification, objection, complaint)
- FAQ matching for common questions
- Simple data extraction (medication names, conditions)
- Manual escalation to support team
- Audit logging

**Version 1.1 (Week 2, April 27, 2026)**
- Improved NLP (confidence scoring refined)
- More FAQs added (based on real user questions)
- Better extraction (entity recognition improved)
- Auto-escalation for critical fields
- Response latency optimized

**Version 2.0 (Month 1, May 20, 2026)**
- Full NLP-based intent classification (trained on Week 1 data)
- Predictive escalation (escalate BEFORE user asks, if we detect hesitation)
- Dynamic response generation (instead of templates only)
- Smart data recovery (if user makes typo, suggest corrections)
- Integration with IPD generator (auto-handle flagged responses)

---

## **SUMMARY: SYSTEM FLOW DIAGRAM**

```
USER TYPES MESSAGE
    ↓
INTENT DETECTION
├─ ANSWER → Extract + Normalize + Save + Next Q
├─ CLARIFICATION → Explain + Provide examples + Wait for response
├─ QUESTION → Search FAQ + Send answer + Redirect to Q
├─ OBJECTION → Acknowledge + Send canned response + Continue
├─ COMPLAINT → Troubleshoot + Escalate if needed
└─ OFF-TOPIC → Friendly redirect + Resend question

ALL PATHS → SAVE TO AUDIT LOG

QUESTIONNAIRE COMPLETE
    ↓
NORMALIZE ALL RESPONSES
├─ High confidence (>0.9) → Use directly
├─ Medium confidence (0.7–0.9) → Use with flag
└─ Low confidence (<0.7) → Mark for manual review

SEND TO IPD GENERATOR
    ↓
IPD WITH NOTES
├─ "Based on 95% confidence..."
├─ "User flagged this as uncertain, consider reviewing..."
└─ Ready for doctor approval

DELIVER TO USER
```

---

**Ready to implement this, or need clarifications on any part?**
