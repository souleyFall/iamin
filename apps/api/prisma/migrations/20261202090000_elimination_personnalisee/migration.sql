-- AlterEnum
ALTER TYPE "TournamentFormat" ADD VALUE 'CUSTOM';

-- CreateTable
CREATE TABLE "PhaseMatchResult" (
    "id" UUID NOT NULL,
    "tournamentId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "qualifiedIds" TEXT[],
    "forfeitIds" TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhaseMatchResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PhaseMatchResult_tournamentId_code_key" ON "PhaseMatchResult"("tournamentId", "code");

-- AddForeignKey
ALTER TABLE "PhaseMatchResult" ADD CONSTRAINT "PhaseMatchResult_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;
