-- Date d'effacement du pseudo d'un joueur par la suppression automatique (vide pour l'existant).
ALTER TABLE "Registration" ADD COLUMN "anonymizedAt" TIMESTAMP(3);
