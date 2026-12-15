CREATE TABLE "core"."finance_participation" (
	"id" serial PRIMARY KEY NOT NULL,
	"member_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"kind" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"basis" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "finance_participation_kind_allowed" CHECK ("core"."finance_participation"."kind" in ('investor', 'author', 'co_author', 'contractor')),
	CONSTRAINT "finance_participation_period_ordered" CHECK ("core"."finance_participation"."ends_on" >= "core"."finance_participation"."starts_on"),
	CONSTRAINT "finance_participation_basis_present" CHECK (length(btrim("core"."finance_participation"."basis")) > 0),
	CONSTRAINT "finance_participation_cancel_agreement" CHECK (("core"."finance_participation"."cancelled_at" is null and "core"."finance_participation"."cancel_reason" is null) or ("core"."finance_participation"."cancelled_at" is not null and "core"."finance_participation"."cancel_reason" is not null and length(btrim("core"."finance_participation"."cancel_reason")) > 0))
);
--> statement-breakpoint
ALTER TABLE "core"."finance_participation" ADD CONSTRAINT "finance_participation_project_id_finance_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "core"."finance_project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

-- Hand-written below this line (#748). `platform:migrate:generate` diffs the
-- schema files only, so none of it is re-proposed or dropped by a later diff.
-- Expand-only: one new table, nothing existing is altered.

-- The links to `core.member(id)` are written by hand, for the ADR-004 §6 reason
-- `0016_audit_columns.sql` §1 states. RESTRICT: the registry may not delete a
-- person out from under a role recorded to their name.
ALTER TABLE "core"."finance_participation" ADD CONSTRAINT "finance_participation_member_id_member_fk" FOREIGN KEY ("member_id") REFERENCES "core"."member"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core"."finance_participation" ADD CONSTRAINT "finance_participation_created_by_member_fk" FOREIGN KEY ("created_by") REFERENCES "core"."member"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core"."finance_participation" ADD CONSTRAINT "finance_participation_updated_by_member_fk" FOREIGN KEY ("updated_by") REFERENCES "core"."member"("id") ON DELETE SET NULL;--> statement-breakpoint

-- Row audit columns are stamped by the database (ADR-004 A2, #516).
CREATE OR REPLACE TRIGGER "finance_participation_audit_columns"
	BEFORE INSERT OR UPDATE ON "core"."finance_participation"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_columns_stamp"();--> statement-breakpoint

-- Universal edit audit (spec 201): every column by value except `basis` and
-- `cancel_reason` — free text that may carry personal details, for which the
-- journal says only that it changed (spec 748).
CREATE OR REPLACE TRIGGER "finance_participation_audit"
	AFTER INSERT OR UPDATE OR DELETE ON "core"."finance_participation"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_row_change"(
		'id', 'member_id', 'project_id', 'kind', 'starts_on', 'ends_on',
		'cancelled_at', 'created_at', 'created_by'
	);
