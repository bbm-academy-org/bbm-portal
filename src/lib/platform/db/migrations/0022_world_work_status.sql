CREATE TABLE "core"."world_work_status" (
	"id" serial PRIMARY KEY NOT NULL,
	"world_key" text NOT NULL,
	"work_id" text NOT NULL,
	"status" text NOT NULL,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "world_work_status_status_allowed" CHECK ("core"."world_work_status"."status" in ('not_started', 'in_progress', 'delivering', 'waiting', 'done')),
	CONSTRAINT "world_work_status_version_positive" CHECK ("core"."world_work_status"."version" > 0),
	CONSTRAINT "world_work_status_world_key_present" CHECK (btrim("core"."world_work_status"."world_key") <> ''),
	CONSTRAINT "world_work_status_work_id_present" CHECK (btrim("core"."world_work_status"."work_id") <> '')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "world_work_status_world_work_unique" ON "core"."world_work_status" USING btree ("world_key","work_id");--> statement-breakpoint

-- Hand-written below this line (#639). `platform:migrate:generate` diffs the
-- schema files only, so none of it is re-proposed or dropped by a later diff.
-- Expand-only: one new table, nothing existing is altered.

-- The actor columns reference `core.member(id)` by hand, for the ADR-004 §6
-- reason `0016_audit_columns.sql` §1 states: a drizzle reference would import
-- `schema/member/` into the world schema directory.
ALTER TABLE "core"."world_work_status" ADD CONSTRAINT "world_work_status_created_by_member_fk" FOREIGN KEY ("created_by") REFERENCES "core"."member"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core"."world_work_status" ADD CONSTRAINT "world_work_status_updated_by_member_fk" FOREIGN KEY ("updated_by") REFERENCES "core"."member"("id") ON DELETE SET NULL;--> statement-breakpoint

-- Row audit columns are stamped by the database (ADR-004 A2, #516): `updated_by`
-- is the author of the current status (spec 633 EARS-862).
CREATE OR REPLACE TRIGGER "world_work_status_audit_columns"
	BEFORE INSERT OR UPDATE ON "core"."world_work_status"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_columns_stamp"();--> statement-breakpoint

-- Universal edit audit (spec 201; spec 633 EARS-864): every column is recorded
-- by value — the journal is the status history, with author, time, old and new.
CREATE OR REPLACE TRIGGER "world_work_status_audit"
	AFTER INSERT OR UPDATE OR DELETE ON "core"."world_work_status"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_row_change"(
		'id', 'world_key', 'work_id', 'status', 'status_changed_at', 'version',
		'created_at', 'created_by'
	);
