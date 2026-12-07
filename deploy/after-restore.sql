-- Appliqué par restore.sh : une sauvegarde remet en base des accès fermés depuis.
-- Chacun se reconnecte ; les invitations et liens de réinitialisation sont à réémettre.
DELETE FROM "Session";
DELETE FROM "MfaChallenge";
DELETE FROM "Invitation" WHERE "usedAt" IS NULL;
UPDATE "ResetTicket" SET "status" = 'OPEN', "issuedAt" = NULL, "expiresAt" = NULL WHERE "status" = 'ISSUED';
UPDATE "ResetTicket" SET "tokenHash" = NULL;
