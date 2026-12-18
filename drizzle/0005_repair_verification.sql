ALTER TABLE "reports" ADD COLUMN "repair_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "repair_verified_by" text;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_repair_verified_by_users_id_fk" FOREIGN KEY ("repair_verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;