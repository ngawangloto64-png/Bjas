-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "migrationBatch" TEXT;

-- AlterTable
ALTER TABLE "Volume" ADD COLUMN     "migrationBatch" TEXT;

-- CreateTable
CREATE TABLE "MigrationBatch" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "summary" JSONB,
    "flagged" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MigrationBatch_pkey" PRIMARY KEY ("id")
);
