CREATE TABLE "fix_confirmations" (
	"id" text PRIMARY KEY NOT NULL,
	"report_id" text NOT NULL,
	"device_hash" text NOT NULL,
	"photo_key" text NOT NULL,
	"verdict" text NOT NULL,
	"photo_verdict" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"review_status" text DEFAULT 'none' NOT NULL,
	"classification" jsonb,
	"model_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fix_confirmations_report_device_unique" UNIQUE("report_id","device_hash"),
	CONSTRAINT "fix_confirmations_lat_check" CHECK ("fix_confirmations"."lat" BETWEEN -90 AND 90),
	CONSTRAINT "fix_confirmations_lng_check" CHECK ("fix_confirmations"."lng" BETWEEN -180 AND 180),
	CONSTRAINT "fix_confirmations_verdict_check" CHECK ("fix_confirmations"."verdict" IN ('repaired', 'still_damaged')),
	CONSTRAINT "fix_confirmations_photo_verdict_check" CHECK ("fix_confirmations"."photo_verdict" IN ('repaired', 'still_damaged', 'unclear')),
	CONSTRAINT "fix_confirmations_review_status_check" CHECK ("fix_confirmations"."review_status" IN ('none', 'pending', 'accepted', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "provinces" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"province_id" text NOT NULL,
	"center_lat" double precision NOT NULL,
	"center_lng" double precision NOT NULL,
	CONSTRAINT "regions_province_slug_unique" UNIQUE("province_id","slug"),
	CONSTRAINT "regions_kind_check" CHECK ("regions"."kind" IN ('kota', 'kabupaten', 'kota_administrasi'))
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"region_id" text NOT NULL,
	"road_name" text,
	"description" text,
	"damage_type" text NOT NULL,
	"severity" text NOT NULL,
	"danger_level" text NOT NULL,
	"base_status" text DEFAULT 'pending_verification' NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	"repair_started_at" timestamp with time zone,
	"official_fix_claimed_at" timestamp with time zone,
	"photo_key" text NOT NULL,
	"duration_estimate" text,
	"causes_accidents" boolean DEFAULT false NOT NULL,
	"is_lit" boolean DEFAULT true NOT NULL,
	"lane_position" text DEFAULT 'left' NOT NULL,
	"road_authority" text DEFAULT 'unknown' NOT NULL,
	"needs_human_review" boolean DEFAULT false NOT NULL,
	"classification" jsonb,
	"model_version" text,
	"device_hash" text,
	"upvotes" integer DEFAULT 0 NOT NULL,
	"hidden_at" timestamp with time zone,
	"hidden_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_lat_check" CHECK ("reports"."lat" BETWEEN -90 AND 90),
	CONSTRAINT "reports_lng_check" CHECK ("reports"."lng" BETWEEN -180 AND 180),
	CONSTRAINT "reports_upvotes_check" CHECK ("reports"."upvotes" >= 0),
	CONSTRAINT "reports_damage_type_check" CHECK ("reports"."damage_type" IN ('pothole', 'longitudinal_crack', 'transverse_crack', 'alligator_crack')),
	CONSTRAINT "reports_severity_check" CHECK ("reports"."severity" IN ('minor', 'moderate', 'severe')),
	CONSTRAINT "reports_danger_level_check" CHECK ("reports"."danger_level" IN ('low', 'medium', 'high')),
	CONSTRAINT "reports_base_status_check" CHECK ("reports"."base_status" IN ('pending_verification', 'verified', 'in_repair')),
	CONSTRAINT "reports_duration_estimate_check" CHECK ("reports"."duration_estimate" IN ('lt_1w', '1_4w', '1_6m', 'gt_6m', 'gt_1y')),
	CONSTRAINT "reports_lane_position_check" CHECK ("reports"."lane_position" IN ('left', 'center', 'right', 'full_width')),
	CONSTRAINT "reports_road_authority_check" CHECK ("reports"."road_authority" IN ('national', 'provincial', 'regency_city', 'unknown'))
);
--> statement-breakpoint
CREATE TABLE "upvotes" (
	"report_id" text NOT NULL,
	"device_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "upvotes_pkey" PRIMARY KEY("report_id","device_hash")
);
--> statement-breakpoint
ALTER TABLE "fix_confirmations" ADD CONSTRAINT "fix_confirmations_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regions" ADD CONSTRAINT "regions_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upvotes" ADD CONSTRAINT "upvotes_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_region_idx" ON "reports" USING btree ("region_id");--> statement-breakpoint
CREATE INDEX "reports_reported_at_idx" ON "reports" USING btree ("reported_at");--> statement-breakpoint
CREATE INDEX "reports_lat_lng_idx" ON "reports" USING btree ("lat","lng");