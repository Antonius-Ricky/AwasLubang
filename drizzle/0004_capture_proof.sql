ALTER TABLE "fix_confirmations" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "fix_confirmations" ADD COLUMN "capture_accuracy_m" integer;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "capture_lat" double precision;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "capture_lng" double precision;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "capture_accuracy_m" integer;