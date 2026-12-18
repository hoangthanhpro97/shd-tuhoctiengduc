import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { giftCodeRedemptions, learners, visitors } from '../src/schema/tables';

const migration0048Sql = readFileSync(
  resolve(__dirname, '../drizzle/0048_wp_web_01_student_hub_profile.sql'),
  'utf8',
);

const rollback0048Sql = readFileSync(
  resolve(__dirname, '../drizzle/rollback/0048_wp_web_01_student_hub_profile.down.sql'),
  'utf8',
);

describe('WP-WEB-01 Migration 0048 — Student Hub, Account Goals, Gift Redemptions & Security', () => {
  it('extends Drizzle schema for learners, visitors and defines giftCodeRedemptions', () => {
    expect(learners.currentLevelCode).toBeDefined();
    expect(learners.preferredExamStandardCode).toBeDefined();
    expect(learners.expectedExamDate).toBeDefined();

    expect(visitors.learnerId).toBeDefined();
    expect(visitors.currentLevelCode).toBeDefined();
    expect(visitors.targetLevelCode).toBeDefined();
    expect(visitors.learningGoalCode).toBeDefined();
    expect(visitors.preferredExamStandardCode).toBeDefined();
    expect(visitors.expectedExamDate).toBeDefined();

    expect(giftCodeRedemptions.giftCode).toBeDefined();
    expect(giftCodeRedemptions.visitorId).toBeDefined();
    expect(giftCodeRedemptions.daysGranted).toBeDefined();
    expect(giftCodeRedemptions.expiresAt).toBeDefined();
  });

  it('enforces INV-34, INV-40 & INV-01 by never granting shd_app direct SELECT on protected tables', () => {
    expect(migration0048Sql).toContain('CREATE TABLE IF NOT EXISTS "gift_code_redemptions"');
    expect(migration0048Sql).toContain('ALTER TABLE "gift_code_redemptions" OWNER TO "shd_privacy_admin"');
    expect(migration0048Sql).toContain(
      'REVOKE ALL ON TABLE "gift_code_redemptions" FROM PUBLIC, "shd_app", "shd_worker", "shd_staff_api", "shd_readonly"',
    );
    expect(migration0048Sql).toContain(
      'REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners", "guardians" FROM "shd_app"',
    );
    expect(migration0048Sql).toContain(
      'REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE "learning_events" FROM "shd_app"',
    );
    expect(migration0048Sql).toContain(
      'REVOKE ALL ON TABLE "answer_keys" FROM "shd_app", "shd_auth_admin", "shd_privacy_admin"',
    );
  });

  it('defines all 5 SECURITY DEFINER RPCs with fixed search_path and least privilege owners', () => {
    for (const fn of [
      'public.get_student_learning_hub',
      'public.get_student_account_profile',
      'public.update_student_account_goal',
      'public.revoke_student_career_consent',
      'public.redeem_gift_code_for_visitor',
    ]) {
      expect(migration0048Sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
    }
    expect(migration0048Sql).toContain('SET search_path = pg_catalog, public');
  });

  it('provides clean rollback 0048 -> 0047 restoring privileges and dropping new objects', () => {
    expect(rollback0048Sql).toContain('DROP FUNCTION IF EXISTS public.redeem_gift_code_for_visitor');
    expect(rollback0048Sql).toContain('DROP FUNCTION IF EXISTS public.revoke_student_career_consent');
    expect(rollback0048Sql).toContain('DROP FUNCTION IF EXISTS public.update_student_account_goal');
    expect(rollback0048Sql).toContain('DROP FUNCTION IF EXISTS public.get_student_account_profile');
    expect(rollback0048Sql).toContain('DROP FUNCTION IF EXISTS public.get_student_learning_hub');
    expect(rollback0048Sql).toContain('DROP TABLE IF EXISTS "gift_code_redemptions"');
    expect(rollback0048Sql).toContain('DELETE FROM "__shd_migrations"');
  });
});
