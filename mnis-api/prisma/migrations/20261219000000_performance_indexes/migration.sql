-- CreateIndex
CREATE INDEX "User_role_facilityEn_idx" ON "User"("role", "facilityEn");

-- CreateIndex
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");

-- CreateIndex
CREATE INDEX "Visit_patientId_idx" ON "Visit"("patientId");

-- CreateIndex
CREATE INDEX "Prescription_status_dispensedAt_idx" ON "Prescription"("status", "dispensedAt");

-- CreateIndex
CREATE INDEX "PrescriptionItem_prescriptionId_idx" ON "PrescriptionItem"("prescriptionId");

-- CreateIndex
CREATE INDEX "RenewalRequest_prescriptionId_idx" ON "RenewalRequest"("prescriptionId");

-- CreateIndex
CREATE INDEX "LabSample_collectedAt_idx" ON "LabSample"("collectedAt");

-- CreateIndex
CREATE INDEX "LabResult_sampleId_idx" ON "LabResult"("sampleId");

-- CreateIndex
CREATE INDEX "ConditionFlag_sampleId_idx" ON "ConditionFlag"("sampleId");

-- CreateIndex
CREATE INDEX "Bed_patientId_idx" ON "Bed"("patientId");

-- CreateIndex
CREATE INDEX "ErCase_patientId_idx" ON "ErCase"("patientId");

-- CreateIndex
CREATE INDEX "ErCase_arrivedAt_idx" ON "ErCase"("arrivedAt");

-- CreateIndex
CREATE INDEX "OrCase_patientId_idx" ON "OrCase"("patientId");

-- CreateIndex
CREATE INDEX "OrCase_bedId_idx" ON "OrCase"("bedId");

