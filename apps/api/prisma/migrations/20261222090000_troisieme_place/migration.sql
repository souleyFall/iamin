-- Match pour la 3e place (D43) : option de l'élimination directe, fausse pour tous les tournois existants.
ALTER TABLE "Tournament" ADD COLUMN "thirdPlace" BOOLEAN NOT NULL DEFAULT false;
