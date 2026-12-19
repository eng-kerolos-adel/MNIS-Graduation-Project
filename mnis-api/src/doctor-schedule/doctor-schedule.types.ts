// ─────────────────────────────────────────────────────────────────────────────
//  Internal types
// ─────────────────────────────────────────────────────────────────────────────

export interface TimeSlot {
  slotStart: string;
  slotEnd: string;
}

export interface DoctorSummary {
  id: string;
  fullNameEn: string;
  fullNameAr: string;
  specialityEn: string | null;
  specialityAr: string | null;
}
