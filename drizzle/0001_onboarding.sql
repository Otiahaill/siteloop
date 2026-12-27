-- Newly signed-up workspaces start with onboarding incomplete.
-- The pre-seeded Hemprod demo workspace skips the wizard and lands on the Dashboard.
ALTER TABLE organizations ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;
UPDATE organizations SET onboarding_completed = 1 WHERE id = 'org_hemprod';
