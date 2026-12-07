-- Rows for the database-source import test, in project-sabai's schema (upstream-database-schema.sql).
-- Ids start at 810000 so they do not meet the tRPC fixture (71xxxx-79xxxx) in the shared test database.
-- 0003 to 0005 are members the referrals point at; 0006 is referenced by nothing (no staff account is made).
INSERT INTO users (id, name, team, role, year, remarks) VALUES
  ('8a000000-0000-4000-8000-000000000001', 'Dr Bopha', 'PN', 'doctor', NULL, NULL),
  ('8a000000-0000-4000-8000-000000000002', 'Nurse Kosal', 'PL', 'nurse', NULL, NULL),
  ('8a000000-0000-4000-8000-000000000003', 'Member Sophea', 'PN', 'PN Head', '3', 'booth lead'),
  ('8a000000-0000-4000-8000-000000000004', 'Member Dara', 'PN', NULL, NULL, NULL),
  ('8a000000-0000-4000-8000-000000000005', 'Member Vanna', 'Other', NULL, NULL, NULL),
  ('8a000000-0000-4000-8000-000000000006', 'Idle Volunteer', 'HE', NULL, '1', NULL);

INSERT INTO village_codes (id, code, name, color_hex, is_visible, created_at, updated_at) VALUES
  (81001, 'DBV1', 'Database Village', '#225588', true, '2025-03-01 08:00:00', '2025-03-01 08:00:00'),
  (81002, 'DBV2', 'Database Hidden Village', '#882255', false, '2025-03-02 08:00:00', '2025-03-02 08:00:00');

INSERT INTO patients (id, name, identification_number, contact_no, gender, drug_allergy, date_of_birth,
                      has_poor_card, has_bs2_card, has_sabai_card, patient_image_public_id, rekognition_face_id) VALUES
  (810001, 'Keo Sreymom', 'ID-810001', '098765432', 'female', 'None', '2016-02-03 00:00:00+00', true, false, true,
   'image/upload/v1700000101/p810001', 'rk-face-810001'),
  (810002, 'Lim Rithy', '', NULL, 'male', '', '1965-11-20 00:00:00+00', false, true, false, '', NULL);

INSERT INTO visits (id, date, patient_id, village_code_id) VALUES
  (820001, '2025-07-01 01:00:00+00', 810001, 81001),
  (820002, '2025-07-02 02:00:00+00', 810002, 81002);

INSERT INTO vitals (id, height, weight, temperature, systolic, diastolic, heart_rate, hemocue_count, diabetes_mellitus,
                    urine_test, blood_glucose_non_fasting, blood_glucose_fasting, hba1c, others, visit_id) VALUES
  (830001, 110.25, 19.50, 36.80, 100, 65, 90, 12.10, false, 'clear', NULL, NULL, NULL, NULL, 820001),
  (830002, 165.00, 60.00, 37.10, 140, 90, 72, NULL, true, NULL, 9.80, 7.20, 6.90, 'on metformin', 820002);

INSERT INTO child_vitals (id, gross_motor, red_reflex, scoliosis, pallor, oral_cavity, heart, abdomen, lungs, hernial_orifices, vital_id) VALUES
  (831001, 'normal', 'present', 'none', false, 'caries', 'S1S2', 'soft', 'clear', 'normal', 830001);

INSERT INTO puberty (id, pubarche, pubarche_age, thelarche, thelarche_age, menarche, menarche_age, additional_notes, vital_id) VALUES
  (832001, false, NULL, true, 9, false, NULL, 'early thelarche', 830001);

INSERT INTO eyesight (id, visit_id, left_eye_degree, right_eye_degree, comments) VALUES
  (840001, 820001, '6/9', '6/6', 'review next year');

INSERT INTO consults (id, date, past_medical_history, consultation, treatment_plan, remarks, doctor_id, visit_id) VALUES
  (860001, '2025-07-01 03:00:00+00', 'none', 'cough for 3 days', 'syrup', NULL, '8a000000-0000-4000-8000-000000000001', 820001),
  (860002, '2025-07-02 04:00:00+00', 'diabetes', 'review', 'continue', 'stable', '8a000000-0000-4000-8000-000000000002', 820002);

INSERT INTO diagnosis (id, details, category, consult_id) VALUES
  (870001, 'URTI', 'Respiratory', 860001),
  (870002, 'Type 2 diabetes', 'Endocrine', 860002),
  (870003, 'Something odd', 'Not A Category', 860002);

-- 899001: live, the mouth photo of dental 885001. 899002: soft-deleted, "mouth photo" of 885002 (not linked: upstream shows
-- none either) and attached to visit 820002. 899003: live attachment of visit 820001. 899004: its patient was deleted.
INSERT INTO files (id, patient_id, s3_key, content_type, file_name, description, is_deleted, created_at) VALUES
  (899001, 810001, 'patients/810001/referral.pdf', 'application/pdf', 'referral.pdf', 'referral letter', false, '2025-07-01 06:00:00'),
  (899002, 810002, 'patients/810002/old.pdf', 'application/pdf', 'old.pdf', '', true, '2025-07-02 06:00:00'),
  (899003, 810001, 'patients/810001/xray.pdf', 'application/pdf', 'xray.pdf', 'X-ray', false, '2025-07-01 07:00:00'),
  (899004, NULL, 'patients/orphan.pdf', 'application/pdf', 'orphan.pdf', '', false, '2025-07-01 08:00:00');

INSERT INTO dental_attachments (visit_id, file_id) VALUES
  (820001, 899003),
  (820002, 899002);

INSERT INTO referral_partners (id, name, remarks, is_active, created_at, updated_at) VALUES
  ('8b000000-0000-4000-8000-000000000001', 'Database Eye Hospital', 'ophthalmology', true, '2025-06-01 00:00:00', '2025-06-02 00:00:00');

-- A past run (the API would refuse to create it) and a closed one on the same day.
INSERT INTO referral_runs (id, date, time, is_accepting_new_referrals, created_at, updated_at) VALUES
  (881001, '2025-07-05', '09:00:00', true, '2025-07-01 00:00:00', '2025-07-04 00:00:00'),
  (881002, '2025-07-05', '13:30:00', false, '2025-07-01 00:00:00', '2025-07-04 00:00:00');

-- 880001: every field set. 880002: the same consult, a second summary, state New, nothing else.
-- 880003: Completed, on the other consult, no summary. Consult 860002 takes 880001's summary.
INSERT INTO referrals (id, referred_for, referral_notes, referral_state, referral_outcome, consult_id, created_at,
                       referred_to_id, referral_summary, updated_at, member_in_charge_id, guardians_contacted, class_of_service,
                       description_of_service, patient_summary_from_screening, remarks_at_booth, referral_run_id,
                       member_on_run_id, present_at_referral_party, follow_up, doctors_updated, amount_paid_usd,
                       amount_paid_riels, member_who_paid_id) VALUES
  (880001, 'Eye clinic', 'blurry vision', 'Seen', 'seen by the ophthalmologist', 860002, '2025-07-02 05:00:00',
   '8b000000-0000-4000-8000-000000000001', '  Blurry vision, eye clinic  ', '2025-07-04 08:00:00',
   '8a000000-0000-4000-8000-000000000003', 'No', 'ImagingDiagnostics',
   'retinal scan', 'diabetic, 60 years', 'came with grandson', 881001,
   '8a000000-0000-4000-8000-000000000004', true, true, true, 12.50,
   50000, '8a000000-0000-4000-8000-000000000005'),
  (880002, 'Dental', NULL, 'New', NULL, 860002, '2025-07-02 05:30:00',
   NULL, 'Second summary', '2025-07-02 05:30:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, false, false, false, NULL, NULL, NULL),
  (880003, 'Chronic', 'follow up BP', 'Completed', NULL, 860001, '2025-07-01 06:00:00',
   NULL, NULL, '2025-07-03 06:00:00', NULL, 'NotApplicable', 'ChronicManagement', NULL, NULL, NULL, 881002,
   NULL, false, false, false, NULL, NULL, NULL);

-- Unique per visit upstream (migration 0036). 885003 has no visit and fails.
INSERT INTO dental (id, visit_id, previous_dental_visit, brushing_frequency, sugar_consumption, facial_symmetry, facial_swelling,
                    lymphadenopathy, mouth_opening, oral_hygiene, plaque, calculus, gingival_condition, caries, missing_teeth,
                    malocclusion, fluoride_status, fluoride_operator, fluoride_tooth_number, sdf_status, chief_complaint,
                    referred_for, referral_priority, referral_notes, recommended_facility, image, mouth_photo_file_id,
                    created_at) VALUES
  (885001, 820001, 'yes', '3+ times', 'moderate', 'asymmetrical', true, 'not assessed', 'limited', 'fair', 'mild', false,
   'inflamed', 'non-cavitated', true, 'suspected', 'done', 'Dr Bopha', '11, 21', 'not done', 'toothache',
   'extraction', 'urgent', 'upper left molar', 'Database Dental Clinic', 'dental/885001.jpg', 899001,
   '2025-07-01 02:30:00+00'),
  (885002, 820002, 'no', 'once', 'high', 'normal', false, 'absent', 'normal', 'poor', 'heavy', true, 'bleeding',
   'cavitated', false, 'not suspected', 'not done', NULL, NULL, NULL, 'pain',
   'not referred', 'routine', NULL, NULL, NULL, 899002,
   '2025-07-02 03:00:00+00'),
  (885003, NULL, 'unknown', 'never', 'low', NULL, NULL, NULL, NULL, 'good', 'none', NULL, 'healthy', 'absent', NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-07-03 00:00:00+00');

INSERT INTO dental_diagnosis (id, dental_id, description) VALUES
  (886001, 885001, 'Dental caries'),
  (886002, 885001, 'Gingivitis');

INSERT INTO medication_active_ingredients (id, name, unit_of_measurement, fall_below, remarks) VALUES
  (890001, 'Metformin', 'tablet', 100, NULL);
INSERT INTO medication_brands (id, name, active_ingredient_id, remarks) VALUES
  (890101, 'Glucophage', 890001, NULL);
-- The import's trigger would need a user; seeds bypass it as upstream's own seeds do.
SET app.bypass_triggers = 'true';
INSERT INTO medication_stock (id, medication_brand_id, quantity, expiry, location, stock_status, remarks) VALUES
  (890201, 890101, 200, '2027-01-01 00:00:00', 'Shelf A', 'active', NULL),
  (890202, 890101, 20, '2027-01-01 00:00:00', 'Shelf A', 'reserved', 'for order'),
  (890203, 890101, 0, '2027-01-01 00:00:00', 'Shelf A', 'active', 'split parent'),
  (890204, 890101, 10, '2027-01-01 00:00:00', 'Shelf A', 'dispensed', NULL);
RESET app.bypass_triggers;

INSERT INTO broadcasts (id, title, body, severity, created_by, created_at, published_at, attempts) VALUES
  (895001, 'Clinic opens', 'Doors open at 8', 'warning', '8a000000-0000-4000-8000-000000000001', '2025-07-01 00:00:00', '2025-07-01 00:00:05', 1);

-- Not importable: counted in the run's notes.
INSERT INTO orders (id, consult_id, dosage_instructions, status, quantity) VALUES
  (897001, 860001, '1 tablet daily', 'PENDING', 10);
INSERT INTO order_items (order_id, stock_id) VALUES (897001, 890201);
INSERT INTO stock_changes (id, stock_id, field, previous_value, new_value, user_id, created_at) VALUES
  (898001, 890201, 'quantity', '210', '200', '8a000000-0000-4000-8000-000000000001', '2025-07-01 00:00:00');
