-- The longest term of a vote as the fifth setting (spec 746 EARS-1017, 1047, 1048, #771).
-- Expanding: it drops no column and no row, and the usual term may only go higher than before.
-- The marked blocks are hand-written; the rest is `platform:migrate:generate`, reordered so
-- that the stored rows have their value before a constraint asks for it.
ALTER TABLE "core"."finance_approval_settings" DROP CONSTRAINT "finance_approval_settings_voting_days";--> statement-breakpoint
ALTER TABLE "core"."finance_budget_proposal" DROP CONSTRAINT "finance_budget_proposal_settings_whole";--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD COLUMN "max_voting_days" integer;--> statement-breakpoint
ALTER TABLE "core"."finance_budget_proposal" ADD COLUMN "max_voting_days" integer;--> statement-breakpoint

-- Hand-written: the edit audit (spec 201) takes the new column by value, first of all the
-- 60 written below.
CREATE OR REPLACE TRIGGER "finance_approval_settings_audit"
	AFTER INSERT OR UPDATE OR DELETE ON "core"."finance_approval_settings"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_row_change"(
		'id', 'voting_days', 'min_voting_days', 'max_voting_days', 'reply_days', 'reaction_days',
		'min_voters', 'created_at', 'created_by'
	);--> statement-breakpoint
CREATE OR REPLACE TRIGGER "finance_budget_proposal_audit"
	AFTER INSERT OR UPDATE OR DELETE ON "core"."finance_budget_proposal"
	FOR EACH ROW EXECUTE FUNCTION "core"."audit_row_change"(
		'id', 'kind', 'budget_id', 'project_id', 'author_member_id', 'total_amount',
		'total_change', 'closes_budget', 'limit_amount', 'currency', 'starts_on',
		'voting_days', 'min_voting_days', 'max_voting_days', 'reply_days', 'reaction_days',
		'min_voters', 'created_at', 'created_by'
	);--> statement-breakpoint

-- Hand-written: 60 days was the rule for every vote until now. A proposal without settings
-- has not opened its vote and stays without.
UPDATE "core"."finance_approval_settings" SET "max_voting_days" = 60;--> statement-breakpoint
UPDATE "core"."finance_budget_proposal" SET "max_voting_days" = 60 WHERE "voting_days" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ALTER COLUMN "max_voting_days" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD CONSTRAINT "finance_approval_settings_max_voting_days" CHECK ("core"."finance_approval_settings"."max_voting_days" between 2 and 180);--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD CONSTRAINT "finance_approval_settings_longest_term_ordered" CHECK ("core"."finance_approval_settings"."max_voting_days" >= "core"."finance_approval_settings"."voting_days");--> statement-breakpoint
ALTER TABLE "core"."finance_approval_settings" ADD CONSTRAINT "finance_approval_settings_voting_days" CHECK ("core"."finance_approval_settings"."voting_days" between 2 and 180);--> statement-breakpoint
ALTER TABLE "core"."finance_budget_proposal" ADD CONSTRAINT "finance_budget_proposal_settings_whole" CHECK (num_nonnulls("core"."finance_budget_proposal"."voting_days", "core"."finance_budget_proposal"."min_voting_days", "core"."finance_budget_proposal"."max_voting_days", "core"."finance_budget_proposal"."reaction_days", "core"."finance_budget_proposal"."min_voters") in (0, 5));
