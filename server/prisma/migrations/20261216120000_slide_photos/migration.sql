-- AlterTable
ALTER TABLE "Slide" ADD COLUMN "calculator" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SlidePhoto" (
    "id" TEXT NOT NULL,
    "slideId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "SlidePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SlidePhoto_imageId_key" ON "SlidePhoto"("imageId");

-- CreateIndex
CREATE INDEX "SlidePhoto_slideId_position_idx" ON "SlidePhoto"("slideId", "position");

-- AddForeignKey
ALTER TABLE "SlidePhoto" ADD CONSTRAINT "SlidePhoto_slideId_fkey" FOREIGN KEY ("slideId") REFERENCES "Slide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlidePhoto" ADD CONSTRAINT "SlidePhoto_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
