-- One open vote instead of rounds (spec 746 «Data model», #788). Expanding: it drops no
-- column and no row. The one exception is the lower bound of two CHECKs of the settings:
-- nothing but migration 0024 has written that row, and it is raised first, below.
-- The three marked blocks are hand-written; the rest is `platform:migrate:generate`.
ALTER TABLE "core"."finance_budget_line" DROP CONSTRAINT "finance_budget_line_one_per_article";--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" DROP CONSTRAINT "finance_approval_settings_voting_days";--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" DROP CONSTRAINT "finance_approval_settings_min_voting_days";--> statement-breakpoint
ALTER TABLE "core"."finance_budget_proposal" DROP CONSTRAINT "finance_budget_proposal_settings_whole";--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ALTER COLUMN "reply_days" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_round" ALTER COLUMN "round_number" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD COLUMN "version_number" integer;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD COLUMN "put_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD COLUMN "term_ends_on" date;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD COLUMN "change_reason" text;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_budget_round_one_per_proposal" ON "core"."finance_budget_round" USING btree ("proposal_id") WHERE "core"."finance_budget_round"."round_number" is null;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD CONSTRAINT "finance_budget_line_one_per_article" UNIQUE NULLS NOT DISTINCT("proposal_id","round_id","category_id","version_number");--> statement-breakpoint

-- Hand-written: the stored terms, before the CHECKs that ask for two days.
UPDATE "core"."finance_approval_settings"
	SET "voting_days" = greatest("voting_days", 2), "min_voting_days" = greatest("min_voting_days", 2)
	WHERE "voting_days" < 2 OR "min_voting_days" < 2;--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD CONSTRAINT "finance_approval_settings_voting_days" CHECK ("core"."finance_approval_settings"."voting_days" between 2 and 60);--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD CONSTRAINT "finance_approval_settings_min_voting_days" CHECK ("core"."finance_approval_settings"."min_voting_days" between 2 and 30);--> statement-breakpoint

-- Hand-written: a line already put to the vote takes the version, the moment and the term
-- of its vote. A draft line has none.
UPDATE "core"."finance_budget_line" AS line
	SET "version_number" = round."version_number",
		"put_at" = round."opened_at",
		"term_ends_on" = CASE WHEN line."amount" > 0 THEN round."deadline_on" END
	FROM "core"."finance_budget_round" AS round
	WHERE round."id" = line."round_id";--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD CONSTRAINT "finance_budget_line_version_positive" CHECK ("core"."finance_budget_line"."version_number" > 0);--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD CONSTRAINT "finance_budget_line_version_whole" CHECK (num_nonnulls("core"."finance_budget_line"."version_number", "core"."finance_budget_line"."put_at") in (0, 2) and ("core"."finance_budget_line"."version_number" is null or "core"."finance_budget_line"."round_id" is not null) and ("core"."finance_budget_line"."term_ends_on" is not null) = ("core"."finance_budget_line"."version_number" is not null and "core"."finance_budget_line"."amount" > 0));--> statement-breakpoint
ALTER TABLE "core"."finance_budget_line" ADD CONSTRAINT "finance_budget_line_change_reason_present" CHECK ("core"."finance_budget_line"."change_reason" is null or ("core"."finance_budget_line"."version_number" is not null and length(btrim("core"."finance_budget_line"."change_reason")) > 0));--> statement-breakpoint
ALTER TABLE "core"."finance_budget_proposal" ADD CONSTRAINT "finance_budget_proposal_settings_whole" CHECK (num_nonnulls("core"."finance_budget_proposal"."voting_days", "core"."finance_budget_proposal"."min_voting_days", "core"."finance_budget_proposal"."reaction_days", "core"."finance_budget_proposal"."min_voters") in (0, 4));--> statement-breakpoint

-- Hand-written: the edit audit (spec 201) takes the new columns by value. The reason of a
-- changed amount is free text, so the journal says only that it changed.
CREATE OR REPLACE TRIGGER "finance_budget_line_audit"
	AFTER INSERT OR UPDATE OR DELETE ON "core"."finance_budget_line"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_row_change"(
		'id', 'proposal_id', 'round_id', 'category_id', 'article_name', 'amount',
		'amount_before', 'version_number', 'put_at', 'term_ends_on', 'created_at', 'created_by'
	);
