-- Récompenses (D44) : barème par place, vide pour tous les tournois existants.
ALTER TABLE "Tournament" ADD COLUMN "rewards" JSONB NOT NULL DEFAULT '[]';
