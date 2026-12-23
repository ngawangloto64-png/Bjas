-- CreateTable
CREATE TABLE "EditorialMember" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "position" TEXT,
    "designation" TEXT,
    "affiliation" TEXT,
    "country" TEXT,
    "email" TEXT,
    "bio" TEXT,
    "image" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditorialMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EditorialMember_category_sortOrder_idx" ON "EditorialMember"("category", "sortOrder");
