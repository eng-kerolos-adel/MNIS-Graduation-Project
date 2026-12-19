-- CreateEnum
CREATE TYPE "Role" AS ENUM ('DOCTOR', 'PHARMACIST', 'LAB_TECH', 'HOSPITAL_STAFF', 'EXECUTIVE', 'ADMIN', 'RECEPTIONIST', 'PATIENT');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('WAITING', 'IN_CONSULTATION', 'COMPLETED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "AppointmentType" AS ENUM ('CLINIC', 'LAB');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "RenewalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RxStatus" AS ENUM ('DRAFT', 'SIGNED', 'VERIFIED', 'DISPENSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SamplePriority" AS ENUM ('ROUTINE', 'URGENT', 'STAT');

-- CreateEnum
CREATE TYPE "SampleStatus" AS ENUM ('AWAITING_COLLECTION', 'IN_TRANSIT', 'RECEIVED', 'PROCESSING', 'RESULTS_ENTERED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ResultFlag" AS ENUM ('NORMAL', 'LOW', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'CLEANING', 'RESERVED', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "ErStatus" AS ENUM ('TRIAGE', 'IN_TREATMENT', 'AWAITING_BED', 'ADMITTED', 'DISCHARGED', 'REFERRED');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('PENDING_REVIEW', 'REVIEWED');

-- CreateEnum
CREATE TYPE "NfcCardStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED', 'REPLACED');

-- CreateEnum
CREATE TYPE "ReferralTarget" AS ENUM ('HOSPITAL', 'LAB', 'PHARMACY');

-- CreateEnum
CREATE TYPE "ReferralUrgency" AS ENUM ('ROUTINE', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BloodUnitStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'USED', 'DISCARDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OrCaseStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'POSTPONED');

-- CreateEnum
CREATE TYPE "ConditionFlagStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('PENDING', 'SUBMITTED', 'APPROVED', 'REJECTED', 'SETTLED');

-- CreateEnum
CREATE TYPE "NotifType" AS ENUM ('APPOINTMENT_CONFIRMED', 'APPOINTMENT_REJECTED', 'LAB_RESULT_READY', 'PRESCRIPTION_DISPENSED', 'REFERRAL_UPDATED', 'RENEWAL_DECIDED', 'CARD_REVOKED', 'GENERAL', 'MEDICATION_REMINDER', 'ADDRESS_CHANGE_REQUEST', 'ADDRESS_CHANGE_DECIDED', 'NEW_APPOINTMENT_REQUEST', 'NEW_RENEWAL_REQUEST', 'NEW_PRESCRIPTION_SIGNED', 'NEW_REFERRAL', 'LAB_ORDER_CREATED', 'EMERGENCY_ALERT');

-- CreateEnum
CREATE TYPE "AddressChangeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT NOT NULL,
    "patientId" TEXT,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "fullNameEn" TEXT NOT NULL,
    "fullNameAr" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "licenseNo" TEXT,
    "specialityEn" TEXT,
    "specialityAr" TEXT,
    "facilityEn" TEXT,
    "facilityAr" TEXT,
    "governorate" TEXT,
    "city" TEXT,
    "district" TEXT,
    "addressEn" TEXT,
    "addressAr" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "role" "Role",
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "statusCode" INTEGER NOT NULL,
    "ip" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotifType" NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "bodyAr" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "PushNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "mti" TEXT NOT NULL,
    "nationalIdEnc" TEXT NOT NULL,
    "nationalIdIdx" TEXT NOT NULL,
    "fullNameEn" TEXT NOT NULL,
    "fullNameAr" TEXT NOT NULL,
    "sex" "Sex" NOT NULL,
    "birthDate" TIMESTAMP(3) NOT NULL,
    "bloodType" TEXT,
    "phone" TEXT,
    "phoneVerifiedAt" TIMESTAMP(3),
    "phoneOtpHash" TEXT,
    "phoneOtpExpiresAt" TIMESTAMP(3),
    "phoneOtpAttempts" INTEGER NOT NULL DEFAULT 0,
    "governorate" TEXT,
    "city" TEXT,
    "district" TEXT,
    "addressEn" TEXT,
    "addressAr" TEXT,
    "photoUrl" TEXT,
    "insuranceActive" BOOLEAN NOT NULL DEFAULT false,
    "organDonor" BOOLEAN NOT NULL DEFAULT false,
    "chronicConditions" JSONB NOT NULL DEFAULT '[]',
    "allergies" JSONB NOT NULL DEFAULT '[]',
    "deletionRequestedAt" TIMESTAMP(3),
    "deletionReason" TEXT,
    "deletionRequestedById" TEXT,
    "deletionRequestedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NfcCard" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "uidHash" TEXT,
    "cardType" TEXT,
    "keyVersion" INTEGER NOT NULL DEFAULT 0,
    "status" "NfcCardStatus" NOT NULL DEFAULT 'ACTIVE',
    "printedById" TEXT,
    "printedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,

    CONSTRAINT "NfcCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AddressChangeRequest" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "currentAddressAr" TEXT,
    "currentAddressEn" TEXT,
    "newGovernorate" TEXT NOT NULL,
    "newCity" TEXT,
    "newDistrict" TEXT,
    "newAddressAr" TEXT NOT NULL,
    "newAddressEn" TEXT,
    "newLatitude" DOUBLE PRECISION,
    "newLongitude" DOUBLE PRECISION,
    "reason" TEXT,
    "status" "AddressChangeStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AddressChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicationReminder" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "prescriptionItemId" TEXT NOT NULL,
    "drugNameEn" TEXT NOT NULL,
    "drugNameAr" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "frequencyEn" TEXT NOT NULL,
    "frequencyAr" TEXT NOT NULL,
    "timesPerDay" INTEGER NOT NULL DEFAULT 1,
    "intervalHours" INTEGER NOT NULL DEFAULT 24,
    "scheduleTimes" JSONB NOT NULL DEFAULT '["09:00"]',
    "durationDays" INTEGER NOT NULL DEFAULT 7,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastTakenAt" TIMESTAMP(3),
    "dosesTakenCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MedicationReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorSchedule" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 20,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visit" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "ticketNo" TEXT NOT NULL,
    "reasonEn" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "status" "VisitStatus" NOT NULL DEFAULT 'WAITING',
    "isEmergency" BOOLEAN NOT NULL DEFAULT false,
    "doctorId" TEXT,
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT,
    "type" "AppointmentType" NOT NULL DEFAULT 'CLINIC',
    "testPanel" TEXT,
    "preferredDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "scheduledAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "physicianId" TEXT NOT NULL,
    "diagnosisEn" TEXT NOT NULL,
    "diagnosisAr" TEXT NOT NULL,
    "icd10" TEXT,
    "status" "RxStatus" NOT NULL DEFAULT 'DRAFT',
    "signedAt" TIMESTAMP(3),
    "signatureHash" TEXT,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "dispensedById" TEXT,
    "dispensedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "isChronic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionItem" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "form" TEXT,
    "dose" TEXT NOT NULL,
    "frequencyEn" TEXT NOT NULL,
    "frequencyAr" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "substitutionAllowed" BOOLEAN NOT NULL DEFAULT true,
    "monthlyAllowance" INTEGER,

    CONSTRAINT "PrescriptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenewalRequest" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "status" "RenewalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "note" TEXT,
    "newPrescriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RenewalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyClaim" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "dispensedById" TEXT NOT NULL,
    "dispensedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "coveragePct" DOUBLE PRECISION NOT NULL,
    "insuranceAmount" DOUBLE PRECISION NOT NULL,
    "patientBalance" DOUBLE PRECISION NOT NULL,
    "status" "ClaimStatus" NOT NULL DEFAULT 'PENDING',
    "settlementId" TEXT,

    CONSTRAINT "PharmacyClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacySettlement" (
    "id" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "totalClaims" INTEGER NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "status" "ClaimStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PharmacySettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChronicAllowance" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "monthlyLimit" INTEGER NOT NULL,
    "consumed" INTEGER NOT NULL DEFAULT 0,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChronicAllowance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrugInventory" (
    "id" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "form" TEXT,
    "batchNo" TEXT,
    "expiryDate" TIMESTAMP(3),
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "reorderAt" INTEGER NOT NULL DEFAULT 10,
    "unitCost" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrugInventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabSample" (
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "panelEn" TEXT NOT NULL,
    "panelAr" TEXT NOT NULL,
    "sampleTypeEn" TEXT NOT NULL,
    "sampleTypeAr" TEXT NOT NULL,
    "orderedById" TEXT NOT NULL,
    "priority" "SamplePriority" NOT NULL DEFAULT 'ROUTINE',
    "status" "SampleStatus" NOT NULL DEFAULT 'AWAITING_COLLECTION',
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" TIMESTAMP(3),
    "enteredById" TEXT,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "referralId" TEXT,

    CONSTRAINT "LabSample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResult" (
    "id" TEXT NOT NULL,
    "sampleId" TEXT NOT NULL,
    "analyteEn" TEXT NOT NULL,
    "analyteAr" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "refLow" DOUBLE PRECISION NOT NULL,
    "refHigh" DOUBLE PRECISION NOT NULL,
    "flag" "ResultFlag" NOT NULL,

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConditionFlag" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "sampleId" TEXT,
    "flaggedById" TEXT NOT NULL,
    "conditionEn" TEXT NOT NULL,
    "conditionAr" TEXT NOT NULL,
    "conditionType" TEXT NOT NULL,
    "status" "ConditionFlagStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConditionFlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reagent" (
    "id" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "catalogNo" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "lowStockAt" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "expiryDate" TIMESTAMP(3),
    "supplierEn" TEXT,
    "supplierAr" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reagent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabInstrument" (
    "id" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "serialNo" TEXT,
    "locationEn" TEXT,
    "locationAr" TEXT,
    "calibIntervalDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabInstrument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalibrationRecord" (
    "id" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "performedById" TEXT NOT NULL,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextDueAt" TIMESTAMP(3) NOT NULL,
    "result" TEXT NOT NULL,
    "notes" TEXT,

    CONSTRAINT "CalibrationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadiologyUpload" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "fileBase64" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RadiologyUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bed" (
    "id" TEXT NOT NULL,
    "wardEn" TEXT NOT NULL,
    "wardAr" TEXT NOT NULL,
    "bedNumber" TEXT NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'AVAILABLE',
    "patientId" TEXT,
    "acuity" INTEGER,
    "admittedAt" TIMESTAMP(3),

    CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErCase" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "arrivalEn" TEXT NOT NULL,
    "arrivalAr" TEXT NOT NULL,
    "complaintEn" TEXT NOT NULL,
    "complaintAr" TEXT NOT NULL,
    "acuity" INTEGER NOT NULL,
    "vitals" JSONB NOT NULL DEFAULT '{}',
    "status" "ErStatus" NOT NULL DEFAULT 'TRIAGE',
    "areaEn" TEXT,
    "areaAr" TEXT,
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "referralId" TEXT,

    CONSTRAINT "ErCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodUnit" (
    "id" TEXT NOT NULL,
    "bloodType" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "BloodUnitStatus" NOT NULL DEFAULT 'AVAILABLE',
    "donorName" TEXT,
    "donorNid" TEXT,
    "unitCode" TEXT NOT NULL,
    "usedForId" TEXT,
    "usedAt" TIMESTAMP(3),
    "disposedAt" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "BloodUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrCase" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "surgeonId" TEXT NOT NULL,
    "bedId" TEXT,
    "procedureEn" TEXT NOT NULL,
    "procedureAr" TEXT NOT NULL,
    "theaterNo" TEXT,
    "scheduledStart" TIMESTAMP(3) NOT NULL,
    "scheduledEnd" TIMESTAMP(3) NOT NULL,
    "status" "OrCaseStatus" NOT NULL DEFAULT 'SCHEDULED',
    "anaesthesiaEn" TEXT,
    "anaesthesiaAr" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "target" "ReferralTarget" NOT NULL,
    "urgency" "ReferralUrgency" NOT NULL DEFAULT 'ROUTINE',
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "reasonEn" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "testPanel" TEXT,
    "medicationEn" TEXT,
    "medicationAr" TEXT,
    "departmentEn" TEXT,
    "departmentAr" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "responseNoteEn" TEXT,
    "responseNoteAr" TEXT,
    "erCaseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "fileBase64" TEXT NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareToken" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_patientId_key" ON "User"("patientId");

-- CreateIndex
CREATE INDEX "User_role_isActive_governorate_idx" ON "User"("role", "isActive", "governorate");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_at_idx" ON "AuditLog"("userId", "at");

-- CreateIndex
CREATE INDEX "AuditLog_resourceType_resourceId_idx" ON "AuditLog"("resourceType", "resourceId");

-- CreateIndex
CREATE UNIQUE INDEX "PushToken_token_key" ON "PushToken"("token");

-- CreateIndex
CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

-- CreateIndex
CREATE INDEX "PushNotification_userId_sentAt_idx" ON "PushNotification"("userId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_mti_key" ON "Patient"("mti");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_nationalIdIdx_key" ON "Patient"("nationalIdIdx");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_phone_key" ON "Patient"("phone");

-- CreateIndex
CREATE INDEX "Patient_fullNameEn_idx" ON "Patient"("fullNameEn");

-- CreateIndex
CREATE INDEX "Patient_governorate_idx" ON "Patient"("governorate");

-- CreateIndex
CREATE UNIQUE INDEX "NfcCard_tokenHash_key" ON "NfcCard"("tokenHash");

-- CreateIndex
CREATE INDEX "NfcCard_patientId_idx" ON "NfcCard"("patientId");

-- CreateIndex
CREATE INDEX "NfcCard_uidHash_idx" ON "NfcCard"("uidHash");

-- CreateIndex
CREATE INDEX "AddressChangeRequest_status_createdAt_idx" ON "AddressChangeRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AddressChangeRequest_doctorId_idx" ON "AddressChangeRequest"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "MedicationReminder_prescriptionItemId_key" ON "MedicationReminder"("prescriptionItemId");

-- CreateIndex
CREATE INDEX "MedicationReminder_patientId_isActive_idx" ON "MedicationReminder"("patientId", "isActive");

-- CreateIndex
CREATE INDEX "MedicationReminder_prescriptionId_idx" ON "MedicationReminder"("prescriptionId");

-- CreateIndex
CREATE INDEX "DoctorSchedule_doctorId_idx" ON "DoctorSchedule"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "DoctorSchedule_doctorId_dayOfWeek_startTime_key" ON "DoctorSchedule"("doctorId", "dayOfWeek", "startTime");

-- CreateIndex
CREATE INDEX "Visit_status_isEmergency_arrivedAt_idx" ON "Visit"("status", "isEmergency", "arrivedAt");

-- CreateIndex
CREATE INDEX "Appointment_status_preferredDate_idx" ON "Appointment"("status", "preferredDate");

-- CreateIndex
CREATE INDEX "Appointment_patientId_idx" ON "Appointment"("patientId");

-- CreateIndex
CREATE INDEX "Appointment_doctorId_status_idx" ON "Appointment"("doctorId", "status");

-- CreateIndex
CREATE INDEX "Appointment_type_status_idx" ON "Appointment"("type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_code_key" ON "Prescription"("code");

-- CreateIndex
CREATE INDEX "Prescription_status_createdAt_idx" ON "Prescription"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Prescription_physicianId_idx" ON "Prescription"("physicianId");

-- CreateIndex
CREATE INDEX "Prescription_patientId_idx" ON "Prescription"("patientId");

-- CreateIndex
CREATE INDEX "RenewalRequest_status_createdAt_idx" ON "RenewalRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RenewalRequest_patientId_idx" ON "RenewalRequest"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyClaim_prescriptionId_key" ON "PharmacyClaim"("prescriptionId");

-- CreateIndex
CREATE INDEX "PharmacyClaim_patientId_idx" ON "PharmacyClaim"("patientId");

-- CreateIndex
CREATE INDEX "PharmacyClaim_status_idx" ON "PharmacyClaim"("status");

-- CreateIndex
CREATE INDEX "PharmacyClaim_settlementId_idx" ON "PharmacyClaim"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacySettlement_periodYear_periodMonth_key" ON "PharmacySettlement"("periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "ChronicAllowance_patientId_idx" ON "ChronicAllowance"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "ChronicAllowance_patientId_itemId_periodYear_periodMonth_key" ON "ChronicAllowance"("patientId", "itemId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "DrugInventory_nameEn_idx" ON "DrugInventory"("nameEn");

-- CreateIndex
CREATE UNIQUE INDEX "LabSample_barcode_key" ON "LabSample"("barcode");

-- CreateIndex
CREATE INDEX "LabSample_status_priority_idx" ON "LabSample"("status", "priority");

-- CreateIndex
CREATE INDEX "LabSample_patientId_idx" ON "LabSample"("patientId");

-- CreateIndex
CREATE INDEX "ConditionFlag_patientId_status_idx" ON "ConditionFlag"("patientId", "status");

-- CreateIndex
CREATE INDEX "ConditionFlag_status_idx" ON "ConditionFlag"("status");

-- CreateIndex
CREATE INDEX "Reagent_nameEn_idx" ON "Reagent"("nameEn");

-- CreateIndex
CREATE INDEX "CalibrationRecord_instrumentId_performedAt_idx" ON "CalibrationRecord"("instrumentId", "performedAt");

-- CreateIndex
CREATE INDEX "RadiologyUpload_patientId_createdAt_idx" ON "RadiologyUpload"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_bedNumber_key" ON "Bed"("bedNumber");

-- CreateIndex
CREATE INDEX "ErCase_status_acuity_idx" ON "ErCase"("status", "acuity");

-- CreateIndex
CREATE UNIQUE INDEX "BloodUnit_unitCode_key" ON "BloodUnit"("unitCode");

-- CreateIndex
CREATE INDEX "BloodUnit_bloodType_status_idx" ON "BloodUnit"("bloodType", "status");

-- CreateIndex
CREATE INDEX "BloodUnit_expiresAt_status_idx" ON "BloodUnit"("expiresAt", "status");

-- CreateIndex
CREATE INDEX "OrCase_scheduledStart_status_idx" ON "OrCase"("scheduledStart", "status");

-- CreateIndex
CREATE INDEX "OrCase_surgeonId_idx" ON "OrCase"("surgeonId");

-- CreateIndex
CREATE INDEX "Referral_patientId_idx" ON "Referral"("patientId");

-- CreateIndex
CREATE INDEX "Referral_senderId_status_idx" ON "Referral"("senderId", "status");

-- CreateIndex
CREATE INDEX "Referral_target_status_idx" ON "Referral"("target", "status");

-- CreateIndex
CREATE INDEX "Document_patientId_createdAt_idx" ON "Document"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "Document_status_idx" ON "Document"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ShareToken_tokenHash_key" ON "ShareToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ShareToken_patientId_idx" ON "ShareToken"("patientId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushToken" ADD CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NfcCard" ADD CONSTRAINT "NfcCard_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AddressChangeRequest" ADD CONSTRAINT "AddressChangeRequest_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationReminder" ADD CONSTRAINT "MedicationReminder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalRequest" ADD CONSTRAINT "RenewalRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalRequest" ADD CONSTRAINT "RenewalRequest_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyClaim" ADD CONSTRAINT "PharmacyClaim_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyClaim" ADD CONSTRAINT "PharmacyClaim_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyClaim" ADD CONSTRAINT "PharmacyClaim_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "PharmacySettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChronicAllowance" ADD CONSTRAINT "ChronicAllowance_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabSample" ADD CONSTRAINT "LabSample_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "LabSample"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConditionFlag" ADD CONSTRAINT "ConditionFlag_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConditionFlag" ADD CONSTRAINT "ConditionFlag_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "LabSample"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalibrationRecord" ADD CONSTRAINT "CalibrationRecord_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "LabInstrument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyUpload" ADD CONSTRAINT "RadiologyUpload_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ErCase" ADD CONSTRAINT "ErCase_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrCase" ADD CONSTRAINT "OrCase_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrCase" ADD CONSTRAINT "OrCase_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareToken" ADD CONSTRAINT "ShareToken_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

