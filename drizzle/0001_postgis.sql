-- Postgres-specific parts of the schema that lib/server/db/schema.ts does not describe.
-- Hand-written. To change any of it, add a new custom migration (docs/backend-dev.md).

-- PostGIS: geography types, ST_DWithin and GIST indexes. Neon and Supabase both offer it.
CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint

-- Report position as a PostGIS point, computed from lat/lng so the two never disagree.
-- Used for "reports within N metres": duplicates, fix confirmations, route search.
ALTER TABLE "reports" ADD COLUMN "location" geography(Point, 4326)
  GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("lng", "lat"), 4326)::geography) STORED;
--> statement-breakpoint
CREATE INDEX "reports_location_gist" ON "reports" USING gist ("location");
--> statement-breakpoint

-- Administrative boundary of a kabupaten/kota. Empty until boundary data is imported;
-- until then a new report gets the region with the nearest centre, which is for
-- development only (see docs/backend-plan.md, section 10).
ALTER TABLE "regions" ADD COLUMN "boundary" geography(MultiPolygon, 4326);
--> statement-breakpoint
CREATE INDEX "regions_boundary_gist" ON "regions" USING gist ("boundary");
--> statement-breakpoint

-- reports.upvotes always equals the number of upvotes rows for the report. The database
-- keeps it, so concurrent supports never lose a count. TRUNCATE does not fire it, which
-- is fine: it only runs on tables being emptied together (db:reset).
CREATE FUNCTION "reports_count_upvotes"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "reports" SET "upvotes" = "upvotes" + 1 WHERE "id" = NEW."report_id";
  ELSE
    UPDATE "reports" SET "upvotes" = "upvotes" - 1 WHERE "id" = OLD."report_id";
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "upvotes_count" AFTER INSERT OR DELETE ON "upvotes"
  FOR EACH ROW EXECUTE FUNCTION "reports_count_upvotes"();
