-- project-sabai's public schema (Drizzle/Supabase), from a pg_dump of an upstream project, reduced to
-- what loads on plain Postgres: enums, tables, sequences, keys, indexes and the RLS flag on consults.
-- Current to upstream migration 0047 (eyesight low-vision checks), 0045 (daily brushing frequency), 0044 (eyesight after-glasses acuity), 0043 (visits.registration_remarks) and 0042 (referral booth/party/money, runs, partners, summary, dental referral,
-- mouth photo, attachments; referral_state is New/Seen/Completed). Tables added by migrations 0032 to 0042 are
-- written as plain CREATE TABLEs at their place below.
-- Left out: Supabase extensions/roles/grants, the auth.users foreign key, and the stock-change trigger
-- with its functions (they call auth.uid()). Used by DatabaseSourceImportTests.

CREATE TYPE "public"."broadcast_severity" AS ENUM (
    'info',
    'warning',
    'critical'
);

CREATE TYPE "public"."dental_absent_present_not_assessed" AS ENUM (
    'absent',
    'present',
    'not assessed'
);

CREATE TYPE "public"."dental_brushing_frequency" AS ENUM (
    'more than twice a day',
    'once a day',
    'less than once a day',
    'never'
);

CREATE TYPE "public"."dental_caries" AS ENUM (
    'absent',
    'non-cavitated',
    'cavitated'
);

CREATE TYPE "public"."dental_done_not_done" AS ENUM (
    'done',
    'not done'
);

CREATE TYPE "public"."dental_facial_symmetry" AS ENUM (
    'normal',
    'asymmetrical'
);

CREATE TYPE "public"."dental_gingival_condition" AS ENUM (
    'healthy',
    'inflamed',
    'bleeding'
);

CREATE TYPE "public"."dental_malocclusion" AS ENUM (
    'not suspected',
    'suspected'
);

CREATE TYPE "public"."dental_normal_limited" AS ENUM (
    'normal',
    'limited'
);

CREATE TYPE "public"."dental_oral_hygiene" AS ENUM (
    'good',
    'fair',
    'poor'
);

CREATE TYPE "public"."dental_plaque" AS ENUM (
    'none',
    'mild',
    'moderate',
    'heavy'
);

CREATE TYPE "public"."dental_sugar_consumption" AS ENUM (
    'low',
    'moderate',
    'high'
);

CREATE TYPE "public"."dental_yes_no_unknown" AS ENUM (
    'yes',
    'no',
    'unknown'
);

CREATE TYPE "public"."gender" AS ENUM (
    'male',
    'female'
);

CREATE TYPE "public"."medication_status" AS ENUM (
    'active',
    'discarded',
    'donated',
    'dispensed',
    'reserved'
);

CREATE TYPE "public"."order_status" AS ENUM (
    'APPROVED',
    'CANCELLED',
    'PENDING'
);

-- Migration 0034: only New, Seen and Completed are left.
CREATE TYPE "public"."referral_state" AS ENUM (
    'New',
    'Seen',
    'Completed'
);

CREATE TYPE "public"."guardians_contacted" AS ENUM (
    'Yes',
    'No',
    'NotApplicable'
);

CREATE TYPE "public"."referral_service_class" AS ENUM (
    'ChronicManagement',
    'ImagingDiagnostics',
    'DefinitiveTreatment',
    'SymptomaticTreatment'
);

CREATE TYPE "public"."dental_referral_priority" AS ENUM (
    'urgent',
    'early',
    'routine'
);

CREATE TYPE "public"."dental_referral_reason" AS ENUM (
    'restorative',
    'extraction',
    'perio',
    'other',
    'not referred'
);

CREATE TYPE "public"."stock_change_field_enum" AS ENUM (
    'location',
    'quantity',
    'stock_status',
    'remarks'
);

CREATE TYPE "public"."users_team" AS ENUM (
    'PN',
    'PL',
    'Computing',
    'HE',
    'PR',
    'Other'
);

CREATE TABLE IF NOT EXISTS "public"."broadcasts" (
    "id" integer NOT NULL,
    "title" character varying(255) NOT NULL,
    "body" "text" NOT NULL,
    "severity" "public"."broadcast_severity" DEFAULT 'info'::"public"."broadcast_severity" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "published_at" timestamp without time zone,
    "attempts" integer DEFAULT 0 NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."broadcasts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."broadcasts_id_seq" OWNED BY "public"."broadcasts"."id";

CREATE TABLE IF NOT EXISTS "public"."child_vitals" (
    "id" integer NOT NULL,
    "gross_motor" "text",
    "red_reflex" "text",
    "scoliosis" "text",
    "pallor" boolean,
    "oral_cavity" "text",
    "heart" "text",
    "abdomen" "text",
    "lungs" "text",
    "hernial_orifices" "text",
    "vital_id" integer NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."child_vitals_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."child_vitals_id_seq" OWNED BY "public"."child_vitals"."id";

CREATE TABLE IF NOT EXISTS "public"."consults" (
    "id" integer NOT NULL,
    "date" timestamp with time zone DEFAULT "now"() NOT NULL,
    "past_medical_history" "text",
    "consultation" "text",
    "treatment_plan" "text",
    "remarks" "text",
    "doctor_id" "uuid" NOT NULL,
    "visit_id" integer NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."consults_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."consults_id_seq" OWNED BY "public"."consults"."id";

CREATE TABLE IF NOT EXISTS "public"."dental" (
    "id" integer NOT NULL,
    "previous_dental_visit" "public"."dental_yes_no_unknown",
    "extraction" boolean,
    "previous_dental_treatment" "public"."dental_yes_no_unknown",
    "toothache" boolean,
    "dental_trauma" boolean,
    "current_toothache" boolean,
    "tooth_sensitivity" boolean,
    "bleeding_gums" boolean,
    "brushing_frequency" "public"."dental_brushing_frequency",
    "fluoride_toothpaste" "public"."dental_yes_no_unknown",
    "sugar_consumption" "public"."dental_sugar_consumption",
    "other_dental_history" character varying(255),
    "chief_complaint" character varying(255),
    "facial_symmetry" "public"."dental_facial_symmetry",
    "facial_swelling" boolean,
    "lymphadenopathy" "public"."dental_absent_present_not_assessed",
    "mouth_opening" "public"."dental_normal_limited",
    "oral_hygiene" "public"."dental_oral_hygiene",
    "plaque" "public"."dental_plaque",
    "calculus" boolean,
    "gingival_condition" "public"."dental_gingival_condition",
    "caries" "public"."dental_caries",
    "missing_teeth" boolean,
    "fractured_teeth" boolean,
    "mucosal_lesions" boolean,
    "malocclusion" "public"."dental_malocclusion",
    "fluoride_status" "public"."dental_done_not_done",
    "fluoride_operator" character varying(255),
    "fluoride_tooth_number" character varying(255),
    "sealant_status" "public"."dental_done_not_done",
    "sealant_operator" character varying(255),
    "sealant_tooth_number" character varying(255),
    "sdf_status" "public"."dental_done_not_done",
    "sdf_operator" character varying(255),
    "sdf_tooth_number" character varying(255),
    "scaling_status" "public"."dental_done_not_done",
    "scaling_operator" character varying(255),
    "scaling_tooth_number" character varying(255),
    "remarks" character varying(255),
    "referred_for" "public"."dental_referral_reason",
    "referral_priority" "public"."dental_referral_priority",
    "referral_notes" character varying(255),
    "recommended_facility" character varying(255),
    "image" "text",
    "mouth_photo_file_id" integer,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "visit_id" integer
);

CREATE TABLE IF NOT EXISTS "public"."dental_diagnosis" (
    "id" integer NOT NULL,
    "dental_id" integer NOT NULL,
    "description" "text" NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."dental_diagnosis_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."dental_diagnosis_id_seq" OWNED BY "public"."dental_diagnosis"."id";

CREATE SEQUENCE IF NOT EXISTS "public"."dental_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."dental_id_seq" OWNED BY "public"."dental"."id";

CREATE TABLE IF NOT EXISTS "public"."diagnosis" (
    "id" integer NOT NULL,
    "details" "text" NOT NULL,
    "category" character varying(255),
    "consult_id" integer NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."diagnosis_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."diagnosis_id_seq" OWNED BY "public"."diagnosis"."id";

CREATE TABLE IF NOT EXISTS "public"."eyesight" (
    "id" integer NOT NULL,
    "visit_id" integer NOT NULL,
    "left_eye_degree" "text",
    "right_eye_degree" "text",
    "left_eye_pinhole" "text",
    "right_eye_pinhole" "text",
    "left_astigmatism" "text",
    "right_astigmatism" "text",
    "comments" "text",
    "left_prescribed_glasses_degree" "text",
    "right_prescribed_glasses_degree" "text",
    "right_eye_degree_after_glasses" "text",
    "left_eye_degree_after_glasses" "text",
    "low_vision_results" "jsonb"
);

CREATE SEQUENCE IF NOT EXISTS "public"."eyesight_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."eyesight_id_seq" OWNED BY "public"."eyesight"."id";

CREATE TABLE IF NOT EXISTS "public"."files" (
    "id" integer NOT NULL,
    "patient_id" integer,
    "s3_key" "text" NOT NULL,
    "content_type" "text" NOT NULL,
    "file_name" "text" NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "is_deleted" boolean DEFAULT false NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."files_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."files_id_seq" OWNED BY "public"."files"."id";

CREATE TABLE IF NOT EXISTS "public"."medication_active_ingredients" (
    "id" integer NOT NULL,
    "name" character varying(255) NOT NULL,
    "unit_of_measurement" character varying(255) NOT NULL,
    "fall_below" integer NOT NULL,
    "remarks" "text"
);

CREATE SEQUENCE IF NOT EXISTS "public"."medication_active_ingredients_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."medication_active_ingredients_id_seq" OWNED BY "public"."medication_active_ingredients"."id";

CREATE TABLE IF NOT EXISTS "public"."medication_brands" (
    "id" integer NOT NULL,
    "name" character varying(255) NOT NULL,
    "active_ingredient_id" integer NOT NULL,
    "remarks" "text"
);

CREATE SEQUENCE IF NOT EXISTS "public"."medication_brands_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."medication_brands_id_seq" OWNED BY "public"."medication_brands"."id";

CREATE TABLE IF NOT EXISTS "public"."medication_stock" (
    "id" integer NOT NULL,
    "medication_brand_id" integer NOT NULL,
    "quantity" integer DEFAULT 0 NOT NULL,
    "expiry" timestamp without time zone NOT NULL,
    "location" character varying(255) NOT NULL,
    "stock_status" "public"."medication_status" DEFAULT 'active'::"public"."medication_status" NOT NULL,
    "remarks" "text"
);

CREATE SEQUENCE IF NOT EXISTS "public"."medication_stock_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."medication_stock_id_seq" OWNED BY "public"."medication_stock"."id";

CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "order_id" integer NOT NULL,
    "stock_id" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" integer NOT NULL,
    "consult_id" integer NOT NULL,
    "dosage_instructions" "text" NOT NULL,
    "status" "public"."order_status" DEFAULT 'PENDING'::"public"."order_status" NOT NULL,
    "quantity" integer NOT NULL,
    CONSTRAINT "quantity_check" CHECK (("quantity" > 0))
);

CREATE SEQUENCE IF NOT EXISTS "public"."orders_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."orders_id_seq" OWNED BY "public"."orders"."id";

CREATE TABLE IF NOT EXISTS "public"."patients" (
    "id" integer NOT NULL,
    "name" character varying(255) NOT NULL,
    "identification_number" character varying(255),
    "contact_no" character varying(255),
    "gender" "public"."gender" NOT NULL,
    "drug_allergy" "text" NOT NULL,
    "date_of_birth" timestamp with time zone NOT NULL,
    "has_poor_card" boolean NOT NULL,
    "has_bs2_card" boolean NOT NULL,
    "has_sabai_card" boolean NOT NULL,
    "patient_image_public_id" "text" NOT NULL,
    "rekognition_face_id" "text"
);

CREATE SEQUENCE IF NOT EXISTS "public"."patients_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."patients_id_seq" OWNED BY "public"."patients"."id";

CREATE TABLE IF NOT EXISTS "public"."puberty" (
    "id" integer NOT NULL,
    "pubarche" boolean,
    "pubarche_age" integer,
    "thelarche" boolean,
    "thelarche_age" integer,
    "menarche" boolean,
    "menarche_age" integer,
    "voice_change" boolean,
    "voice_change_age" integer,
    "testicular_growth" boolean,
    "testicular_growth_age" integer,
    "additional_notes" "text",
    "vital_id" integer NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."puberty_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."puberty_id_seq" OWNED BY "public"."puberty"."id";

CREATE TABLE IF NOT EXISTS "public"."referrals" (
    "id" integer NOT NULL,
    "referred_for" "text" NOT NULL,
    "referral_notes" "text",
    "referral_state" "public"."referral_state" DEFAULT 'New'::"public"."referral_state" NOT NULL,
    "referral_outcome" "text",
    "consult_id" integer NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    -- Migrations 0032, 0035 and 0040
    "referred_to_id" "uuid",
    "referral_summary" character varying(255),
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "member_in_charge_id" "uuid",
    "guardians_contacted" "public"."guardians_contacted",
    "class_of_service" "public"."referral_service_class",
    "description_of_service" "text",
    "patient_summary_from_screening" "text",
    "remarks_at_booth" "text",
    "referral_run_id" integer,
    "member_on_run_id" "uuid",
    "present_at_referral_party" boolean DEFAULT false NOT NULL,
    "follow_up" boolean DEFAULT false NOT NULL,
    "doctors_updated" boolean DEFAULT false NOT NULL,
    "amount_paid_usd" numeric(10,2),
    "amount_paid_riels" integer,
    "member_who_paid_id" "uuid"
);

CREATE TABLE IF NOT EXISTS "public"."referral_partners" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "name" character varying(255) NOT NULL,
    "remarks" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."referral_runs" (
    "id" serial PRIMARY KEY,
    "date" date NOT NULL,
    "time" time NOT NULL,
    "is_accepting_new_referrals" boolean DEFAULT true NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "referral_runs_date_time_unique" UNIQUE ("date", "time")
);

CREATE SEQUENCE IF NOT EXISTS "public"."referrals_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."referrals_id_seq" OWNED BY "public"."referrals"."id";

CREATE TABLE IF NOT EXISTS "public"."stock_changes" (
    "id" integer NOT NULL,
    "stock_id" integer NOT NULL,
    "field" "public"."stock_change_field_enum" NOT NULL,
    "previous_value" character varying NOT NULL,
    "new_value" character varying NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."stock_changes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."stock_changes_id_seq" OWNED BY "public"."stock_changes"."id";

CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "auth_user_id" "uuid",
    "name" character varying(255) NOT NULL,
    "year" character varying(255),
    "team" "public"."users_team",
    "role" character varying(255),
    "remarks" "text",
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL
);

CREATE TABLE IF NOT EXISTS "public"."village_codes" (
    "id" integer NOT NULL,
    "code" character varying(255) NOT NULL,
    "name" character varying(255) NOT NULL,
    "color_hex" character varying(7) NOT NULL,
    "is_visible" boolean DEFAULT true NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."village_codes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."village_codes_id_seq" OWNED BY "public"."village_codes"."id";

CREATE TABLE IF NOT EXISTS "public"."visits" (
    "id" integer NOT NULL,
    "date" timestamp with time zone DEFAULT "now"() NOT NULL,
    "patient_id" integer NOT NULL,
    "village_code_id" integer NOT NULL,
    "registration_remarks" text
);

CREATE SEQUENCE IF NOT EXISTS "public"."visits_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."visits_id_seq" OWNED BY "public"."visits"."id";

CREATE TABLE IF NOT EXISTS "public"."vitals" (
    "id" integer NOT NULL,
    "height" numeric(5,2),
    "weight" numeric(5,2),
    "temperature" numeric(4,2),
    "systolic" integer,
    "diastolic" integer,
    "heart_rate" integer,
    "hemocue_count" numeric(5,2),
    "diabetes_mellitus" boolean,
    "urine_test" "text",
    "blood_glucose_non_fasting" numeric(5,2),
    "blood_glucose_fasting" numeric(5,2),
    "hba1c" numeric(5,2),
    "others" "text",
    "visit_id" integer NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS "public"."vitals_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "public"."vitals_id_seq" OWNED BY "public"."vitals"."id";

ALTER TABLE ONLY "public"."broadcasts" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."broadcasts_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."child_vitals" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."child_vitals_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."consults" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."consults_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."dental" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."dental_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."dental_diagnosis" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."dental_diagnosis_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."diagnosis" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."diagnosis_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."eyesight" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."eyesight_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."files" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."files_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."medication_active_ingredients" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."medication_active_ingredients_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."medication_brands" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."medication_brands_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."medication_stock" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."medication_stock_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."orders" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."orders_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."patients" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."patients_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."puberty" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."puberty_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."referrals" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."referrals_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."stock_changes" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."stock_changes_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."village_codes" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."village_codes_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."visits" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."visits_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."vitals" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."vitals_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."broadcasts"
    ADD CONSTRAINT "broadcasts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."child_vitals"
    ADD CONSTRAINT "child_vitals_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."child_vitals"
    ADD CONSTRAINT "child_vitals_vital_id_unique" UNIQUE ("vital_id");

ALTER TABLE ONLY "public"."consults"
    ADD CONSTRAINT "consults_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."dental_diagnosis"
    ADD CONSTRAINT "dental_diagnosis_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."dental"
    ADD CONSTRAINT "dental_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."diagnosis"
    ADD CONSTRAINT "diagnosis_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."eyesight"
    ADD CONSTRAINT "eyesight_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."eyesight"
    ADD CONSTRAINT "eyesight_visit_id_unique" UNIQUE ("visit_id");

ALTER TABLE ONLY "public"."files"
    ADD CONSTRAINT "files_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."files"
    ADD CONSTRAINT "files_s3_key_unique" UNIQUE ("s3_key");

ALTER TABLE ONLY "public"."medication_active_ingredients"
    ADD CONSTRAINT "medication_active_ingredients_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."medication_brands"
    ADD CONSTRAINT "medication_brands_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."medication_stock"
    ADD CONSTRAINT "medication_stock_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_stock_id_pk" PRIMARY KEY ("order_id", "stock_id");

ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."patients"
    ADD CONSTRAINT "patients_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."puberty"
    ADD CONSTRAINT "puberty_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."puberty"
    ADD CONSTRAINT "puberty_vital_id_unique" UNIQUE ("vital_id");

ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."stock_changes"
    ADD CONSTRAINT "stock_changes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_auth_user_id_unique" UNIQUE ("auth_user_id");

ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."village_codes"
    ADD CONSTRAINT "village_codes_code_unique" UNIQUE ("code");

ALTER TABLE ONLY "public"."village_codes"
    ADD CONSTRAINT "village_codes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."visits"
    ADD CONSTRAINT "visits_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."vitals"
    ADD CONSTRAINT "vitals_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."vitals"
    ADD CONSTRAINT "vitals_visit_id_unique" UNIQUE ("visit_id");

CREATE INDEX "files_patient_id_created_at_idx" ON "public"."files" USING "btree" ("patient_id", "created_at" DESC NULLS LAST);

CREATE INDEX "stock_changes_stock_id_id_idx" ON "public"."stock_changes" USING "btree" ("stock_id", "id");

ALTER TABLE ONLY "public"."broadcasts"
    ADD CONSTRAINT "broadcasts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."child_vitals"
    ADD CONSTRAINT "child_vitals_vital_id_vitals_id_fk" FOREIGN KEY ("vital_id") REFERENCES "public"."vitals"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."consults"
    ADD CONSTRAINT "consults_doctor_id_users_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."users"("id");

ALTER TABLE ONLY "public"."consults"
    ADD CONSTRAINT "consults_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id");

ALTER TABLE ONLY "public"."dental_diagnosis"
    ADD CONSTRAINT "dental_diagnosis_dental_id_dental_id_fk" FOREIGN KEY ("dental_id") REFERENCES "public"."dental"("id");

ALTER TABLE ONLY "public"."dental"
    ADD CONSTRAINT "dental_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id");

ALTER TABLE ONLY "public"."diagnosis"
    ADD CONSTRAINT "diagnosis_consult_id_consults_id_fk" FOREIGN KEY ("consult_id") REFERENCES "public"."consults"("id");

ALTER TABLE ONLY "public"."eyesight"
    ADD CONSTRAINT "eyesight_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."files"
    ADD CONSTRAINT "files_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."medication_brands"
    ADD CONSTRAINT "medication_brands_active_ingredient_id_medication_active_ingred" FOREIGN KEY ("active_ingredient_id") REFERENCES "public"."medication_active_ingredients"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."medication_stock"
    ADD CONSTRAINT "medication_stock_medication_brand_id_medication_brands_id_fk" FOREIGN KEY ("medication_brand_id") REFERENCES "public"."medication_brands"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");

ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_stock_id_medication_stock_id_fk" FOREIGN KEY ("stock_id") REFERENCES "public"."medication_stock"("id");

ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_consult_id_consults_id_fk" FOREIGN KEY ("consult_id") REFERENCES "public"."consults"("id");

ALTER TABLE ONLY "public"."puberty"
    ADD CONSTRAINT "puberty_vital_id_vitals_id_fk" FOREIGN KEY ("vital_id") REFERENCES "public"."vitals"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_consult_id_consults_id_fk" FOREIGN KEY ("consult_id") REFERENCES "public"."consults"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."stock_changes"
    ADD CONSTRAINT "stock_changes_stock_id_medication_stock_id_fk" FOREIGN KEY ("stock_id") REFERENCES "public"."medication_stock"("id");

ALTER TABLE ONLY "public"."stock_changes"
    ADD CONSTRAINT "stock_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");

ALTER TABLE ONLY "public"."visits"
    ADD CONSTRAINT "visits_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id");

ALTER TABLE ONLY "public"."visits"
    ADD CONSTRAINT "visits_village_code_id_village_codes_id_fk" FOREIGN KEY ("village_code_id") REFERENCES "public"."village_codes"("id");

ALTER TABLE ONLY "public"."vitals"
    ADD CONSTRAINT "vitals_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE CASCADE;

-- Migrations 0036, 0039 to 0042: one dental record per visit, mouth photo, referral runs and partners, attachments.
ALTER TABLE ONLY "public"."dental" ADD CONSTRAINT "dental_visit_id_unique" UNIQUE ("visit_id");
ALTER TABLE ONLY "public"."dental"
    ADD CONSTRAINT "dental_mouth_photo_file_id_files_id_fk" FOREIGN KEY ("mouth_photo_file_id") REFERENCES "public"."files"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referred_to_id_fk" FOREIGN KEY ("referred_to_id") REFERENCES "public"."referral_partners"("id") ON DELETE RESTRICT,
    ADD CONSTRAINT "referrals_member_in_charge_id_fk" FOREIGN KEY ("member_in_charge_id") REFERENCES "public"."users"("id"),
    ADD CONSTRAINT "referrals_member_on_run_id_fk" FOREIGN KEY ("member_on_run_id") REFERENCES "public"."users"("id"),
    ADD CONSTRAINT "referrals_member_who_paid_id_fk" FOREIGN KEY ("member_who_paid_id") REFERENCES "public"."users"("id"),
    ADD CONSTRAINT "referrals_referral_run_id_fk" FOREIGN KEY ("referral_run_id") REFERENCES "public"."referral_runs"("id") ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS "public"."dental_attachments" (
    "visit_id" integer NOT NULL REFERENCES "public"."visits"("id") ON DELETE CASCADE,
    "file_id" integer NOT NULL REFERENCES "public"."files"("id") ON DELETE CASCADE,
    CONSTRAINT "dental_attachments_visit_id_file_id_pk" PRIMARY KEY ("visit_id", "file_id")
);

ALTER TABLE "public"."consults" ENABLE ROW LEVEL SECURITY;
