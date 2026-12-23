-- Hook Library: each proven opening abstracted into a reusable fill-in template. Additive only.
ALTER TABLE growth.hook_proofs ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT '';
