-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'REJECTED');

-- DropIndex
DROP INDEX "PharmacySettlement_periodYear_periodMonth_key";

-- DropIndex
DROP INDEX "Bed_bedNumber_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "assistsDoctorId" TEXT;

-- AlterTable
ALTER TABLE "Visit" ADD COLUMN     "facilityId" TEXT,
ADD COLUMN     "vitalsSummary" TEXT;

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "PrescriptionItem" ADD COLUMN     "dispensedInventoryId" TEXT,
ADD COLUMN     "unitPrice" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PharmacyClaim" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "PharmacySettlement" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "DrugInventory" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "Reagent" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "LabInstrument" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "RadiologyUpload" ADD COLUMN     "bodyPartAr" TEXT,
ADD COLUMN     "bodyPartEn" TEXT,
ADD COLUMN     "facilityId" TEXT,
ADD COLUMN     "findingsAr" TEXT,
ADD COLUMN     "findingsEn" TEXT,
ADD COLUMN     "modality" TEXT;

-- AlterTable
ALTER TABLE "Bed" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "ErCase" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "BloodUnit" ADD COLUMN     "component" TEXT NOT NULL DEFAULT 'PACKED_RBC',
ADD COLUMN     "facilityId" TEXT,
ADD COLUMN     "volumeMl" INTEGER NOT NULL DEFAULT 450;

-- AlterTable
ALTER TABLE "OrCase" ADD COLUMN     "facilityId" TEXT;

-- CreateTable
CREATE TABLE "RecommendationFollowUp" (
    "id" TEXT NOT NULL,
    "recommendationId" TEXT NOT NULL,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecommendationFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecommendationFollowUp_recommendationId_key" ON "RecommendationFollowUp"("recommendationId");

-- CreateIndex
CREATE INDEX "RecommendationFollowUp_status_idx" ON "RecommendationFollowUp"("status");

-- CreateIndex
CREATE INDEX "User_assistsDoctorId_idx" ON "User"("assistsDoctorId");

-- CreateIndex
CREATE INDEX "Visit_facilityId_status_arrivedAt_idx" ON "Visit"("facilityId", "status", "arrivedAt");

-- CreateIndex
CREATE INDEX "Appointment_facilityId_type_status_idx" ON "Appointment"("facilityId", "type", "status");

-- CreateIndex
CREATE INDEX "PharmacyClaim_facilityId_status_idx" ON "PharmacyClaim"("facilityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacySettlement_facilityId_periodYear_periodMonth_key" ON "PharmacySettlement"("facilityId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "DrugInventory_facilityId_quantity_idx" ON "DrugInventory"("facilityId", "quantity");

-- CreateIndex
CREATE INDEX "Reagent_facilityId_idx" ON "Reagent"("facilityId");

-- CreateIndex
CREATE INDEX "LabInstrument_facilityId_idx" ON "LabInstrument"("facilityId");

-- CreateIndex
CREATE INDEX "RadiologyUpload_facilityId_createdAt_idx" ON "RadiologyUpload"("facilityId", "createdAt");

-- CreateIndex
CREATE INDEX "Bed_facilityId_status_idx" ON "Bed"("facilityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_facilityId_bedNumber_key" ON "Bed"("facilityId", "bedNumber");

-- CreateIndex
CREATE INDEX "ErCase_facilityId_status_idx" ON "ErCase"("facilityId", "status");

-- CreateIndex
CREATE INDEX "BloodUnit_facilityId_status_idx" ON "BloodUnit"("facilityId", "status");

-- CreateIndex
CREATE INDEX "OrCase_facilityId_scheduledStart_idx" ON "OrCase"("facilityId", "scheduledStart");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_assistsDoctorId_fkey" FOREIGN KEY ("assistsDoctorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyClaim" ADD CONSTRAINT "PharmacyClaim_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacySettlement" ADD CONSTRAINT "PharmacySettlement_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrugInventory" ADD CONSTRAINT "DrugInventory_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reagent" ADD CONSTRAINT "Reagent_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabInstrument" ADD CONSTRAINT "LabInstrument_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyUpload" ADD CONSTRAINT "RadiologyUpload_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ErCase" ADD CONSTRAINT "ErCase_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodUnit" ADD CONSTRAINT "BloodUnit_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrCase" ADD CONSTRAINT "OrCase_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================================
-- Data step: move existing records to their owning facility. Nothing is deleted.
-- Rules, in order: (1) the facility of the staff member who created the record,
-- (2) the only active facility of the right type, (3) otherwise left unassigned
-- (NULL) for an admin to assign from the portal.
-- ============================================================================

-- Blood units kept "component|volume|free notes" in notes; move them to real columns.
UPDATE "BloodUnit"
SET "component" = CASE WHEN split_part("notes", '|', 1) <> '' THEN split_part("notes", '|', 1) ELSE 'PACKED_RBC' END,
    "volumeMl"  = CASE WHEN split_part("notes", '|', 2) ~ '^[0-9]+$' THEN split_part("notes", '|', 2)::int ELSE 450 END,
    "notes"     = NULLIF(substring("notes" from '^[^|]*\|[^|]*\|(.*)$'), '')
WHERE "notes" LIKE '%|%';

-- (1) creator's facility
UPDATE "RadiologyUpload" r SET "facilityId" = u."facilityId"
FROM "User" u WHERE r."facilityId" IS NULL AND u.id = r."uploadedById" AND u."facilityId" IS NOT NULL;

UPDATE "OrCase" o SET "facilityId" = u."facilityId"
FROM "User" u WHERE o."facilityId" IS NULL AND u.id = o."createdById" AND u."facilityId" IS NOT NULL;

UPDATE "PharmacyClaim" c SET "facilityId" = COALESCE(p."pharmacyId", u."facilityId")
FROM "Prescription" p LEFT JOIN "User" u ON u.id = p."dispensedById"
WHERE c."facilityId" IS NULL AND p.id = c."prescriptionId";

UPDATE "Visit" v SET "facilityId" = u."facilityId"
FROM "User" u WHERE v."facilityId" IS NULL AND u.id = v."doctorId" AND u."facilityId" IS NOT NULL;

UPDATE "LabInstrument" i SET "facilityId" = sub.fid
FROM (
  SELECT DISTINCT ON (c."instrumentId") c."instrumentId" AS iid, u."facilityId" AS fid
  FROM "CalibrationRecord" c JOIN "User" u ON u.id = c."performedById"
  WHERE u."facilityId" IS NOT NULL
  ORDER BY c."instrumentId", c."performedAt" ASC
) sub
WHERE i."facilityId" IS NULL AND i.id = sub.iid;

-- ER cases used to carry the hospital name inside areaEn ("Area — Hospital").
UPDATE "ErCase" e SET "facilityId" = f.id
FROM "Facility" f
WHERE e."facilityId" IS NULL AND f.type = 'HOSPITAL'
  AND position(lower(f."nameEn") IN lower(coalesce(e."areaEn", ''))) > 0;

-- (2) the only active facility of the right type
UPDATE "DrugInventory" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'PHARMACY' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'PHARMACY' AND "isActive") = 1;
UPDATE "PharmacyClaim" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'PHARMACY' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'PHARMACY' AND "isActive") = 1;
UPDATE "PharmacySettlement" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'PHARMACY' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'PHARMACY' AND "isActive") = 1;

UPDATE "Reagent" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'LAB' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'LAB' AND "isActive") = 1;
UPDATE "LabInstrument" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'LAB' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'LAB' AND "isActive") = 1;
UPDATE "RadiologyUpload" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'RADIOLOGY' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'RADIOLOGY' AND "isActive") = 1;

UPDATE "Bed" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive") = 1;
UPDATE "BloodUnit" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive") = 1;
UPDATE "ErCase" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive") = 1;
UPDATE "OrCase" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'HOSPITAL' AND "isActive") = 1;
UPDATE "Visit" SET "facilityId" = (SELECT id FROM "Facility" WHERE type = 'CLINIC' AND "isActive")
WHERE "facilityId" IS NULL AND (SELECT count(*) FROM "Facility" WHERE type = 'CLINIC' AND "isActive") = 1;

-- Radiology titles were "<modality> — <body part>"; keep them and fill the new columns.
UPDATE "RadiologyUpload"
SET "modality"   = split_part("titleEn", ' — ', 1),
    "bodyPartEn" = NULLIF(substring("titleEn" from position(' — ' IN "titleEn") + 3), ''),
    "bodyPartAr" = CASE WHEN position(' — ' IN "titleAr") > 0 THEN substring("titleAr" from position(' — ' IN "titleAr") + 3) ELSE NULL END
WHERE "modality" IS NULL AND position(' — ' IN "titleEn") > 0;

-- Clinic assistants were linked to their doctor through licenseNo = 'AST:<doctor email>'.
UPDATE "User" a SET "assistsDoctorId" = d.id, "licenseNo" = NULL
FROM "User" d
WHERE a."licenseNo" LIKE 'AST:%' AND d.role = 'DOCTOR'
  AND lower(d.email) = lower(btrim(substring(a."licenseNo" from 5)));

-- Visit vitals were appended to the reason as " [Vitals: ...]"; move them to their own column.
UPDATE "Visit"
SET "vitalsSummary" = substring("reasonEn" from '\[Vitals: (.*)\]$'),
    "reasonEn" = regexp_replace("reasonEn", '\s*\[Vitals: .*\]$', ''),
    "reasonAr" = regexp_replace("reasonAr", '\s*\[Vitals: .*\]$', '')
WHERE "reasonEn" LIKE '%[Vitals: %';

-- Appointments belong to the provider's facility (doctor's clinic or the lab).
UPDATE "Appointment" a SET "facilityId" = u."facilityId"
FROM "User" u WHERE a."facilityId" IS NULL AND u.id = a."doctorId" AND u."facilityId" IS NOT NULL;
