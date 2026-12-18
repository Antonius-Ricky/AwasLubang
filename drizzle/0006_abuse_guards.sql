ALTER TABLE "fix_confirmations" ADD COLUMN "photo_dhash" bigint;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "review_reasons" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "photo_dhash" bigint;--> statement-breakpoint
CREATE INDEX "reports_device_hash_idx" ON "reports" USING btree ("device_hash");--> statement-breakpoint
CREATE INDEX "reports_region_created_idx" ON "reports" USING btree ("region_id","created_at");--> statement-breakpoint
-- Before the hold rules the classifier was the only reason a report waited for review.
UPDATE "reports" SET "review_reasons" = '{classifier}' WHERE "needs_human_review";