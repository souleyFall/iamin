-- Joueurs fictifs (D35) : créés au tirage pour compléter les places libres.
ALTER TABLE "Registration" ADD COLUMN "fictitious" BOOLEAN NOT NULL DEFAULT false;
