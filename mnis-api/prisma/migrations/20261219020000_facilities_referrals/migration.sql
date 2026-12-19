-- CreateEnum
CREATE TYPE "FacilityType" AS ENUM ('HOSPITAL', 'CLINIC', 'PHARMACY', 'LAB', 'RADIOLOGY');

-- CreateEnum
CREATE TYPE "ConsentMethod" AS ENUM ('VERBAL_AT_CLINIC', 'APP');

-- AlterEnum
ALTER TYPE "ReferralStatus" ADD VALUE 'IN_PROGRESS';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "facilityId" TEXT;

-- AlterTable
ALTER TABLE "Prescription" ADD COLUMN     "pharmacyChangedAt" TIMESTAMP(3),
ADD COLUMN     "pharmacyId" TEXT;

-- AlterTable
ALTER TABLE "LabSample" ADD COLUMN     "labFacilityId" TEXT;

-- AlterTable
ALTER TABLE "Referral" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentMethod" "ConsentMethod",
ADD COLUMN     "consentRecordedById" TEXT,
ADD COLUMN     "consentRevokedAt" TIMESTAMP(3),
ADD COLUMN     "resultSummaryAr" TEXT,
ADD COLUMN     "resultSummaryEn" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "targetDepartmentId" TEXT,
ADD COLUMN     "targetFacilityId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "Facility" (
    "id" TEXT NOT NULL,
    "type" "FacilityType" NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "governorate" TEXT,
    "city" TEXT,
    "district" TEXT,
    "addressEn" TEXT,
    "addressAr" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Facility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityDepartment" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacilityDepartment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Facility_type_isActive_governorate_idx" ON "Facility"("type", "isActive", "governorate");

-- CreateIndex
CREATE UNIQUE INDEX "Facility_type_nameEn_key" ON "Facility"("type", "nameEn");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityDepartment_facilityId_nameEn_key" ON "FacilityDepartment"("facilityId", "nameEn");

-- CreateIndex
CREATE INDEX "User_facilityId_role_idx" ON "User"("facilityId", "role");

-- CreateIndex
CREATE INDEX "Prescription_pharmacyId_status_idx" ON "Prescription"("pharmacyId", "status");

-- CreateIndex
CREATE INDEX "LabSample_labFacilityId_status_idx" ON "LabSample"("labFacilityId", "status");

-- CreateIndex
CREATE INDEX "Referral_targetFacilityId_status_idx" ON "Referral"("targetFacilityId", "status");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityDepartment" ADD CONSTRAINT "FacilityDepartment_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_pharmacyId_fkey" FOREIGN KEY ("pharmacyId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabSample" ADD CONSTRAINT "LabSample_labFacilityId_fkey" FOREIGN KEY ("labFacilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_targetFacilityId_fkey" FOREIGN KEY ("targetFacilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_targetDepartmentId_fkey" FOREIGN KEY ("targetDepartmentId") REFERENCES "FacilityDepartment"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ─────────────────────────────────────────────────────────────────────────────
-- Data: turn the free-text facility names on staff accounts into Facility rows.
-- Same type rules the admin facilities screen already used: any hospital staff → HOSPITAL;
-- lab staff → RADIOLOGY when a radiology role is present, else LAB; doctor or clinic
-- assistant → CLINIC; pharmacist → PHARMACY. Names are matched case-insensitively.
-- Nothing is deleted; the facilityEn/facilityAr text on users is kept as-is.
-- ─────────────────────────────────────────────────────────────────────────────
WITH staff AS (
  SELECT *, lower(btrim("facilityEn")) AS k
  FROM "User"
  WHERE "role" <> 'PATIENT' AND nullif(btrim("facilityEn"), '') IS NOT NULL
),
grouped AS (
  SELECT
    k,
    min(btrim("facilityEn")) AS name_en,
    coalesce(min(nullif(btrim("facilityAr"), '')), min(btrim("facilityEn"))) AS name_ar,
    bool_or("role" = 'HOSPITAL_STAFF') AS has_hospital,
    bool_or("role" = 'LAB_TECH') AS has_lab,
    bool_or("role" = 'LAB_TECH' AND (upper(coalesce("specialityEn", '')) LIKE 'RADIOLOGY%'
                                     OR upper(coalesce("licenseNo", '')) LIKE 'RAD-%')) AS has_radiology,
    bool_or("role" = 'DOCTOR' OR "specialityEn" = 'CLINIC_ASSISTANT') AS has_clinic,
    bool_or("role" = 'PHARMACIST') AS has_pharmacy,
    min("governorate") AS governorate,
    min("city") AS city,
    min("district") AS district,
    min("addressEn") AS address_en,
    min("addressAr") AS address_ar,
    min("latitude") AS latitude,
    min("longitude") AS longitude
  FROM staff
  GROUP BY k
)
INSERT INTO "Facility" ("id", "type", "nameEn", "nameAr", "governorate", "city", "district",
                        "addressEn", "addressAr", "latitude", "longitude", "updatedAt")
SELECT
  gen_random_uuid()::text,
  (CASE
     WHEN has_hospital THEN 'HOSPITAL'
     WHEN has_lab AND has_radiology THEN 'RADIOLOGY'
     WHEN has_lab THEN 'LAB'
     WHEN has_clinic THEN 'CLINIC'
     ELSE 'PHARMACY'
   END)::"FacilityType",
  name_en, name_ar, governorate, city, district, address_en, address_ar, latitude, longitude,
  CURRENT_TIMESTAMP
FROM grouped
WHERE has_hospital OR has_lab OR has_clinic OR has_pharmacy
ON CONFLICT ("type", "nameEn") DO NOTHING;

UPDATE "User" u
SET "facilityId" = f."id"
FROM "Facility" f
WHERE u."role" <> 'PATIENT'
  AND u."facilityId" IS NULL
  AND lower(btrim(u."facilityEn")) = lower(f."nameEn");

-- Older referrals that named a facility in their department text get linked to it.
UPDATE "Referral" r
SET "targetFacilityId" = f."id"
FROM "Facility" f
WHERE r."targetFacilityId" IS NULL
  AND lower(btrim(coalesce(r."departmentEn", ''))) = lower(f."nameEn")
  AND ((r."target" = 'HOSPITAL' AND f."type" = 'HOSPITAL')
    OR (r."target" = 'LAB' AND f."type" IN ('LAB', 'RADIOLOGY'))
    OR (r."target" = 'PHARMACY' AND f."type" = 'PHARMACY'));
