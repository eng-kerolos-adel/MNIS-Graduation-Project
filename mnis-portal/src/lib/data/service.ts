/**
 * Data layer: talks to the MNIS API and maps its flat/UPPER_CASE responses into the
 * bilingual domain types the screens already use. Screens never see raw API shapes.
 */
import { request } from "@/lib/api/client";
import type {
  Bed, Bilingual, ConditionFlagItem, ERCase, LabResultPanel, LabResultRow, LabSample, Medication,
  NationalIdentity, PatientDocument, Prescription, QueueTicket,
} from "@/types/domain";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

export type FacilityType = "HOSPITAL" | "CLINIC" | "PHARMACY" | "LAB" | "RADIOLOGY";
export type ReferralTarget = "HOSPITAL" | "LAB" | "PHARMACY";
export interface FacilityDepartment { id: string; nameEn: string; nameAr: string; isActive?: boolean }
export interface FacilityInfo {
  id: string; type: FacilityType; nameEn: string; nameAr: string;
  governorate: string | null; city: string | null; district: string | null;
  addressEn: string | null; addressAr: string | null; latitude: number | null; longitude: number | null;
  phone: string | null; isActive: boolean; departments: FacilityDepartment[]; _count?: { staff: number };
}
/** Facility types that can receive each kind of referral. */
export const FACILITY_TYPES_FOR_TARGET: Record<ReferralTarget, FacilityType[]> = {
  HOSPITAL: ["HOSPITAL"], LAB: ["LAB", "RADIOLOGY"], PHARMACY: ["PHARMACY"],
};

const b = (en?: string | null, ar?: string | null): Bilingual => ({ en: en ?? ar ?? "", ar: ar ?? en ?? "" });
const kebab = (s: string) => s.toLowerCase().replace(/_/g, "-");
const upper = (s: string) => s.toUpperCase().replace(/-/g, "_");
const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const ageOf = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 31_557_600_000));

function genderAvatar(sex: "MALE" | "FEMALE") {
  const bg = sex === "FEMALE" ? "#0D6E6E" : "#0F3D5E";
  const label = sex === "FEMALE" ? "F" : "M";
  const svg =
    sex === "FEMALE"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="20" fill="${bg}"/><circle cx="60" cy="44" r="20" fill="#E2E8F0"/><path d="M36 46c0-15 10-26 24-26s24 11 24 26v14c0 4-3 6-6 6H42c-3 0-6-2-6-6V46z" fill="#CBD5E1" opacity="0.55"/><path d="M26 106c4-20 18-30 34-30s30 10 34 30" fill="#E2E8F0"/><text x="104" y="22" font-family="sans-serif" font-size="12" font-weight="bold" fill="#99F6E4" text-anchor="end">${label}</text></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="20" fill="${bg}"/><circle cx="60" cy="44" r="20" fill="#E2E8F0"/><path d="M28 106c4-20 17-30 32-30s28 10 32 30" fill="#E2E8F0"/><text x="104" y="22" font-family="sans-serif" font-size="12" font-weight="bold" fill="#93C5FD" text-anchor="end">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const bilingualList = (v: unknown): Bilingual[] =>
  Array.isArray(v) ? v.map((x: Raw) => b(x?.en, x?.ar)) : [];

export function mapPatient(p: Raw): NationalIdentity {
  return {
    mti: p.mti,
    nationalId: p.nationalId ?? "",
    fullName: b(p.fullNameEn, p.fullNameAr),
    sex: p.sex === "MALE" ? "male" : "female",
    age: p.birthDate ? ageOf(p.birthDate) : 0,
    bloodType: p.bloodType ?? "—",
    phone: p.phone ?? null,
    phoneVerifiedAt: p.phoneVerifiedAt ?? null,
    photoUrl: p.photoUrl || genderAvatar(p.sex === "FEMALE" ? "FEMALE" : "MALE"),
    governorate: p.governorate ?? null,
    district: p.district ?? null,
    address: b(p.addressEn, p.addressAr),
    insuranceActive: !!p.insuranceActive,
    chronicConditions: bilingualList(p.chronicConditions),
    allergies: bilingualList(p.allergies),
    organDonor: !!p.organDonor,
    deletionRequestedAt: p.deletionRequestedAt ?? null,
    deletionReason: p.deletionReason ?? null,
    deletionRequestedByName: p.deletionRequestedByName ?? null,
    // keep the id so actions can reference the patient
    ...({ id: p.id } as object),
  } as NationalIdentity;
}
export const patientId = (p: NationalIdentity): string => (p as unknown as { id: string }).id;

const mapVisit = (v: Raw): QueueTicket => ({
  id: v.id,
  patient: mapPatient(v.patient),
  ticketNo: v.ticketNo,
  arrivalTime: v.arrivedAt,
  reason: b(v.reasonEn, v.reasonAr),
  status: kebab(v.status) as QueueTicket["status"],
  isEmergency: !!v.isEmergency,
  waitMinutes: minutesSince(v.arrivedAt),
  doctorId: v.doctorId ?? undefined,
  doctorName: v.doctor ? b(v.doctor.fullNameEn, v.doctor.fullNameAr) : undefined,
});

const mapMedication = (i: Raw): Medication => ({
  id: i.id,
  name: b(i.nameEn, i.nameAr),
  form: b(i.form, i.form),
  dose: i.dose,
  frequency: b(i.frequencyEn, i.frequencyAr),
  durationDays: i.durationDays,
  quantity: i.quantity,
  substitutionAllowed: !!i.substitutionAllowed,
  stockStatus: "in-stock", // the API does not track stock yet — UI must not display this field
  unitPrice: 0,
});

const mapRx = (r: Raw): Prescription => ({
  id: r.id,
  patient: mapPatient(r.patient),
  physician: r.physician ? b(r.physician.fullNameEn, r.physician.fullNameAr) : b("", ""),
  physicianLicense: r.physician?.licenseNo ?? "",
  verifiedBy: r.verifiedBy ? b(r.verifiedBy.fullNameEn, r.verifiedBy.fullNameAr) : undefined,
  dispensedBy: r.dispensedBy ? b(r.dispensedBy.fullNameEn, r.dispensedBy.fullNameAr) : undefined,
  signatureHash: r.signatureHash ?? undefined,
  createdAt: r.createdAt,
  diagnosis: b(r.diagnosisEn, r.diagnosisAr),
  icd10: r.icd10 ?? "",
  medications: (r.items ?? []).map(mapMedication),
  signed: r.status !== "DRAFT",
  status: kebab(r.status) as Prescription["status"],
});
export const rxCode = (r: Prescription) => r.id.slice(0, 8).toUpperCase();

const mapSample = (s: Raw): LabSample => {
  const rawTypeEn = String(s.sampleTypeEn ?? "");
  const rawTypeAr = String(s.sampleTypeAr ?? "");
  const atEn = rawTypeEn.includes(" @ ") ? rawTypeEn.split(" @ ")[1]?.trim() : undefined;
  const atAr = rawTypeAr.includes(" @ ") ? rawTypeAr.split(" @ ")[1]?.trim() : undefined;
  return {
    id: s.id,
    barcode: s.barcode,
    patient: mapPatient(s.patient),
    testPanel: b(s.panelEn, s.panelAr),
    sampleType: b(rawTypeEn.split(" @ ")[0], rawTypeAr.split(" @ ")[0]),
    orderedBy: s.orderedBy ? b(s.orderedBy.fullNameEn, s.orderedBy.fullNameAr) : b("", ""),
    facility:
      atEn || atAr
        ? b(atEn, atAr)
        : s.orderedBy?.facilityEn || s.orderedBy?.facilityAr
          ? b(s.orderedBy.facilityEn, s.orderedBy.facilityAr)
          : undefined,
    enteredById: s.enteredById ?? undefined,
    enteredBy: s.enteredBy ? b(s.enteredBy.fullNameEn, s.enteredBy.fullNameAr) : undefined,
    verifiedBy: s.verifiedBy ? b(s.verifiedBy.fullNameEn, s.verifiedBy.fullNameAr) : undefined,
    collectedAt: s.collectedAt,
    priority: String(s.priority).toLowerCase() as LabSample["priority"],
    status: kebab(s.status) as LabSample["status"],
    results: Array.isArray(s.results) ? s.results.map(mapRow) : [],
  };
};

const mapRow = (r: Raw): LabResultRow => ({
  id: r.id, analyte: b(r.analyteEn, r.analyteAr), value: r.value, unit: r.unit,
  refLow: r.refLow, refHigh: r.refHigh, flag: String(r.flag).toLowerCase() as LabResultRow["flag"],
});

const mapBed = (x: Raw): Bed => ({
  id: x.id,
  ward: b(x.wardEn, x.wardAr),
  bedNumber: x.bedNumber,
  status: String(x.status).toLowerCase() as Bed["status"],
  patient: x.patient ? mapPatient(x.patient) : undefined,
  acuity: x.acuity ?? undefined,
  admittedAt: x.admittedAt ?? undefined,
  equipment: [],
});

const mapEr = (c: Raw): ERCase => ({
  id: c.id,
  patient: mapPatient(c.patient),
  arrivalMode: b(c.arrivalEn, c.arrivalAr),
  arrivedAt: c.arrivedAt,
  chiefComplaint: b(c.complaintEn, c.complaintAr),
  acuity: c.acuity,
  vitals: (c.vitals ?? {}) as ERCase["vitals"],
  status: kebab(c.status) as ERCase["status"],
  assignedArea: b(c.areaEn, c.areaAr),
});

const post = <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {} });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body });

export const api = {
  /* ---------------- queue & patients ---------------- */
  getQueue: async () => (await request<Raw[]>("/queue")).map(mapVisit),
  callNext: async (doctorId?: string) => mapVisit(await post<Raw>("/queue/call-next", doctorId ? { doctorId } : {})),
  setVisitStatus: async (id: string, status: QueueTicket["status"], vitalsSummary?: string) =>
    mapVisit(await patch<Raw>(`/queue/${id}/status`, { status: upper(status), ...(vitalsSummary ? { vitalsSummary } : {}) })),
  createTicket: (body: { patientId: string; reasonEn: string; reasonAr: string; isEmergency?: boolean; doctorId?: string }) => post<Raw>("/queue", body),
  searchPatients: async (q: string) => (await request<Raw[]>(`/patients?q=${encodeURIComponent(q)}`)).map(mapPatient),
  getPatient: async (id: string) => mapPatient(await request<Raw>(`/patients/${id}`)),
  getPatientDocuments: (patientId: string) => request<PatientDocument[]>(`/patients/${patientId}/documents`),
  getPatientDocumentFile: (docId: string) => request<PatientDocument>(`/patients/documents/${docId}/file`),
  reviewPatientDocument: (docId: string) => patch<PatientDocument>(`/patients/documents/${docId}/review`, {}),

  /* ---------------- prescriptions ---------------- */
  getPrescriptions: async (patientId?: string) =>
    (await request<Raw[]>(`/prescriptions${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ""}`)).map(mapRx),
  createAndSignPrescription: async (body: {
    patientId: string; diagnosisEn: string; diagnosisAr: string; icd10?: string; isChronic?: boolean; pharmacyId?: string;
    items: { nameEn: string; nameAr: string; form?: string; dose: string; frequencyEn: string; frequencyAr: string; durationDays: number; quantity: number; substitutionAllowed?: boolean; isChronic?: boolean; monthlyAllowance?: number }[];
  }) => {
    const created = await post<Raw>("/prescriptions", body);
    return mapRx(await post<Raw>(`/prescriptions/${created.id}/sign`));
  },
  verifyRx: async (id: string) => mapRx(await post<Raw>(`/prescriptions/${id}/verify`)),
  getStockOptions: (id: string) => request<StockOptionsItem[]>(`/prescriptions/${id}/stock-options`),
  dispenseRx: async (id: string, allocations: { itemId: string; inventoryId: string }[]) =>
    mapRx(await post<Raw>(`/prescriptions/${id}/dispense`, { allocations })),
  rejectRx: async (id: string, reason: string) => mapRx(await post<Raw>(`/prescriptions/${id}/reject`, { reason })),

  /* ---------------- lab ---------------- */
  getLabSamples: async (patientId?: string) =>
    (await request<Raw[]>(`/lab/samples${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ""}`)).map(mapSample),
  getLabResultPanels: async (): Promise<LabResultPanel[]> =>
    (await request<Raw[]>("/lab/samples"))
      .filter((s) => ["PROCESSING", "RESULTS_ENTERED", "VERIFIED"].includes(s.status))
      .map((s) => ({
        id: s.id,
        sample: mapSample(s),
        rows: (s.results ?? []).map(mapRow),
        verified: s.status === "VERIFIED",
        entered: s.status !== "PROCESSING",
        verifiedBy: s.verifiedBy ? b(s.verifiedBy.fullNameEn, s.verifiedBy.fullNameAr) : undefined,
      } as LabResultPanel)),
  getConditionFlags: (patientId?: string) =>
    request<ConditionFlagItem[]>(`/lab/samples/condition-flags${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ""}`),
  createConditionFlag: (body: { patientId: string; sampleId?: string; conditionEn: string; conditionAr: string; conditionType: "ALLERGY" | "CHRONIC_CONDITION" }) =>
    post<ConditionFlagItem>("/lab/samples/condition-flags", body),
  reviewConditionFlag: (id: string, status: "APPROVED" | "REJECTED", reviewNote?: string) =>
    patch<ConditionFlagItem>(`/lab/samples/condition-flags/${id}/review`, { status, reviewNote }),
  setSampleStatus: async (id: string, status: LabSample["status"], rejectReason?: string) =>
    mapSample(await patch<Raw>(`/lab/samples/${id}/status`, { status: upper(status), rejectReason })),
  enterResults: (id: string, rows: { analyteEn: string; analyteAr: string; value: number; unit: string; refLow: number; refHigh: number }[]) =>
    post<Raw>(`/lab/samples/${id}/results`, { rows }),
  verifyLab: (id: string) => post<Raw>(`/lab/samples/${id}/verify`),

  /* ---------------- hospital ---------------- */
  getBeds: async () => (await request<Raw[]>("/hospital/beds")).map(mapBed),
  createBed: async (body: { wardEn: string; wardAr: string; bedNumber: string }) => mapBed(await post<Raw>("/hospital/beds", body)),
  setBedStatus: async (id: string, status: Bed["status"]) => mapBed(await patch<Raw>(`/hospital/beds/${id}/status`, { status: upper(status) })),
  getErCases: async () => (await request<Raw[]>("/hospital/er")).map(mapEr),
  admitEr: async (id: string, bedId: string) => mapEr(await post<Raw>(`/hospital/er/${id}/admit`, { bedId })),

  /* ---------------- analytics ---------------- */
  getKpis: () => request<{
    beds: { total: number; occupied: number; occupancyPct: number };
    er: { open: number; critical: number };
    prescriptions: Record<string, number>;
    lab: { openSamples: number };
    clinics: { waiting: number };
    generatedAt: string;
  }>("/analytics/kpis"),

  /* ---------------- reception ---------------- */
  openCitizenAccount: (body: { nationalId: string; fullNameEn: string; fullNameAr: string; sex: "MALE" | "FEMALE"; birthDate: string; bloodType?: string; phone?: string; photoUrl?: string; insuranceActive?: boolean; governorate?: string; district?: string; addressAr?: string; addressEn?: string; chronicConditions?: {en:string,ar:string}[]; allergies?: {en:string,ar:string}[] }) =>
    post<{ patientId: string; mti: string; loginId: string; phone?: string | null; temporaryPassword: string; nfcToken?: string }>("/reception/citizens", body),
  updateCitizenPhoto: (patientId: string, photoUrl: string) =>
    patch<Raw>(`/reception/citizens/${patientId}/photo`, { photoUrl }),
  updateCitizenPhone: (patientId: string, phone: string) =>
    patch<{ patientId: string; phone: string | null; phoneMasked: string | null; phoneVerifiedAt: string | null }>(`/reception/citizens/${patientId}/phone`, { phone }),
  updateCitizenAddress: (patientId: string, body: { governorate?: string; district?: string; addressAr: string; addressEn?: string }) =>
    patch<Raw>(`/reception/citizens/${patientId}/address`, body),
  getPendingCitizenDeletions: async () =>
    (await request<Raw[]>("/reception/citizens/deletion-requests")).map(mapPatient),
  requestCitizenDeletion: (patientId: string, reason: string) =>
    post<Raw>(`/reception/citizens/${patientId}/deletion-request`, { reason }),
  approveCitizenDeletion: (patientId: string) =>
    post<{ deleted: boolean; patientId: string; mti: string }>(`/reception/citizens/${patientId}/deletion-approve`),
  rejectCitizenDeletion: (patientId: string) =>
    post<Raw>(`/reception/citizens/${patientId}/deletion-reject`),
  sendCitizenPush: (patientId: string, body: { titleAr: string; titleEn: string; bodyAr: string; bodyEn: string }) =>
    post<{ ok: boolean; notificationId: string; tokensCount: number; sent: number }>(`/reception/citizens/${patientId}/notify`, body),
  resetCitizenPassword: (patientId: string) => post<{ temporaryPassword: string }>(`/reception/citizens/${patientId}/reset-password`),
  getAppointments: async () =>
    (await request<Raw[]>("/appointments")).map((a) => ({
      id: a.id as string,
      patient: mapPatient(a.patient),
      type: (a.type ?? "CLINIC") as "CLINIC" | "LAB",
      testPanel: (a.testPanel ?? null) as string | null,
      preferredDate: a.preferredDate as string,
      reason: a.reason as string,
      status: a.status as "REQUESTED" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "COMPLETED",
      scheduledAt: (a.scheduledAt ?? null) as string | null,
      doctorId: (a.doctorId ?? null) as string | null,
      doctor: a.doctor
        ? {
            id: a.doctor.id as string,
            fullNameEn: a.doctor.fullNameEn as string,
            fullNameAr: a.doctor.fullNameAr as string,
            specialityEn: (a.doctor.specialityEn ?? null) as string | null,
            specialityAr: (a.doctor.specialityAr ?? null) as string | null,
            facilityEn: (a.doctor.facilityEn ?? null) as string | null,
            facilityAr: (a.doctor.facilityAr ?? null) as string | null,
          }
        : null,
    })),
  getDoctors: () =>
    request<{ id: string; fullNameEn: string; fullNameAr: string; specialityEn?: string; specialityAr?: string; facilityEn?: string; facilityAr?: string; licenseNo?: string }[]>("/doctors"),
  getLabs: () =>
    request<{ id: string; nameEn: string; nameAr: string; staffNameEn: string; staffNameAr: string; licenseNo?: string | null }[]>("/schedule/labs"),
  getHospitals: () =>
    request<{ id: string; nameEn: string; nameAr: string; staffNameEn: string; staffNameAr: string; licenseNo?: string | null }[]>("/schedule/hospitals"),
  getDoctorSlots: (doctorId: string, date: string) => request<{ slotStart: string; slotEnd: string }[]>(`/schedule/doctors/${doctorId}/slots?date=${encodeURIComponent(date)}`),
  confirmAppointment: (id: string, body: { scheduledAt: string; doctorId?: string; note?: string }) => post<Raw>(`/appointments/${id}/confirm`, body),
  checkInAppointment: (id: string) => post<{ appointment: Raw; visit: { id: string; ticketNo: string } }>(`/appointments/${id}/check-in`),
  rejectAppointment: (id: string, note?: string) => post<Raw>(`/appointments/${id}/reject`, { note }),

  /* ---------------- doctor: schedule & referrals ---------------- */
  getMySchedule: () => request<Raw[]>("/schedule/my"),
  upsertSchedule: (body: any) => post<Raw>("/schedule/my", body),
  deleteSchedule: (id: string) => request<Raw>(`/schedule/my/${id}`, { method: "DELETE" }),
  getRenewals: async () =>
    (await request<Raw[]>("/renewals")).map((r) => ({
      id: r.id as string,
      patient: mapPatient(r.patient),
      createdAt: r.createdAt as string,
      prescription: r.prescription ? mapRx({ ...r.prescription, patient: r.patient }) : undefined,
    })),
  approveRenewal: (id: string) => post<{ renewalId: string; draftPrescriptionId: string }>(`/renewals/${id}/approve`),
  rejectRenewal: (id: string, note?: string) => post<Raw>(`/renewals/${id}/reject`, { note }),
  redeemShare: async (code: string) => {
    const r = await post<Raw>("/shares/redeem", { code: code.trim().toUpperCase() });
    return {
      patient: mapPatient(r.patient),
      prescriptions: (r.prescriptions as Raw[]).map((x) => mapRx({ ...x, patient: r.patient })),
      labs: (r.labs as Raw[]).map((s) => ({ sample: mapSample({ ...s, patient: r.patient }), rows: (s.results ?? []).map(mapRow) })),
      visits: (r.visits as Raw[]).map((v) => mapVisit({ ...v, patient: r.patient })),
    };
  },

  /* ---------------- admin ---------------- */
  listUsers: () => request<{ id: string; email: string | null; role: string; fullNameEn: string; fullNameAr: string; licenseNo: string | null; specialityEn?: string | null; specialityAr?: string | null; facilityEn?: string | null; facilityAr?: string | null; isActive: boolean; mustChangePassword: boolean }[]>("/admin/users"),
  getFacilities: () => request<{
    key: string;
    facilityType: "CLINIC" | "LAB" | "RADIOLOGY" | "HOSPITAL" | "PHARMACY" | "RECEPTION" | "COMMAND";
    facilityEn: string;
    facilityAr: string;
    governorate?: string | null;
    city?: string | null;
    district?: string | null;
    addressEn?: string | null;
    addressAr?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    staffCount: number;
    staff: {
      id: string;
      email: string | null;
      role: string;
      fullNameEn: string;
      fullNameAr: string;
      licenseNo: string | null;
      specialityEn?: string | null;
      specialityAr?: string | null;
      governorate?: string | null;
      city?: string | null;
      district?: string | null;
      addressEn?: string | null;
      addressAr?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      isActive: boolean;
      mustChangePassword?: boolean;
      failedLogins?: number;
      lockedUntil?: string | null;
      createdAt?: string;
    }[];
  }[]>("/admin/users/facilities"),
  createFacilityBundle: (body: {
    facilityType: "CLINIC" | "LAB" | "HOSPITAL" | "PHARMACY";
    labSubType?: "ANALYSIS" | "RADIOLOGY";
    facilityEn: string;
    facilityAr: string;
    primaryEmail: string;
    primaryNameEn: string;
    primaryNameAr: string;
    secondaryEmail?: string;
    secondaryNameEn?: string;
    secondaryNameAr?: string;
    specialityEn?: string;
    specialityAr?: string;
    licenseNo?: string;
    governorate?: string;
    city?: string;
    district?: string;
    addressEn?: string;
    addressAr?: string;
    latitude?: number;
    longitude?: number;
  }) => post<{
    facilityType: string;
    facilityEn: string;
    facilityAr: string;
    accounts: { user: Raw; temporaryPassword: string; roleLabelEn: string; roleLabelAr: string }[];
  }>("/admin/users/facilities", body),
  updateStaffLocation: (id: string, body: { governorate: string; city?: string; district?: string; addressAr: string; addressEn?: string; latitude?: number; longitude?: number; applyToFacility?: boolean }) =>
    patch<Raw>(`/admin/users/${id}/location`, body),
  getAddressChangeRequests: () => request<Raw[]>("/admin/users/address-requests"),
  approveAddressChangeRequest: (id: string, note?: string) => post<Raw>(`/admin/users/address-requests/${id}/approve`, note ? { note } : {}),
  rejectAddressChangeRequest: (id: string, note?: string) => post<Raw>(`/admin/users/address-requests/${id}/reject`, note ? { note } : {}),
  getAuditLogs: () => request<Raw[]>("/admin/users/audit-logs"),
  getSecurityPosture: () => request<Raw>("/admin/users/security-posture"),
  createStaff: (body: { email: string; role: string; fullNameEn: string; fullNameAr: string; licenseNo?: string; specialityEn?: string; specialityAr?: string; facilityEn?: string; facilityAr?: string; governorate?: string; city?: string; district?: string; addressAr?: string; addressEn?: string; latitude?: number; longitude?: number }) =>
    post<{ user: { id: string }; temporaryPassword: string }>("/admin/users", body),
  requestMyAddressChange: (body: { newGovernorate: string; newCity?: string; newDistrict?: string; newAddressAr: string; newAddressEn?: string; newLatitude?: number; newLongitude?: number; reason?: string }) =>
    post<Raw>("/schedule/address-change-requests", body),
  getMyAddressChangeRequests: () => request<Raw[]>("/schedule/address-change-requests/my"),
  setUserActive: (id: string, isActive: boolean) => patch<Raw>(`/admin/users/${id}/active`, { isActive }),
  resetUserPassword: (id: string) => post<{ temporaryPassword: string }>(`/admin/users/${id}/reset-password`),
  deleteStaff: (id: string) => request<{ ok: boolean; deletedId: string }>(`/admin/users/${id}`, { method: "DELETE" }),
  getActiveSessions: () => request<{ id: string; ip?: string | null; userAgent?: string | null; createdAt: string; expiresAt: string }[]>("/auth/sessions"),
  revokeAllSessions: () => post<{ revoked: number }>("/auth/sessions/revoke-all"),

  /* ---------------- NEW: Pharmacy ---------------- */
  getPharmacyClaims: () => request<Raw[]>("/pharmacy/claims"),
  createPharmacyClaim: (body: { prescriptionId: string; coveragePct: number }) => post<Raw>("/pharmacy/claims", body),
  submitClaim: (id: string) => patch<Raw>(`/pharmacy/claims/${id}/submit`, {}),
  getPharmacySettlements: () => request<Raw[]>("/pharmacy/settlements"),
  runPharmacySettlement: (year: number, month: number) => post<Raw>("/pharmacy/settlements/run", { year, month }),
  getPharmacyInventory: () => request<Raw[]>("/pharmacy/inventory"),
  createDrug: (body: any) => post<Raw>("/pharmacy/inventory", body),
  updateDrug: (id: string, body: any) => patch<Raw>(`/pharmacy/inventory/${id}`, body),
  getChronicAllowances: (patientId: string) => request<Raw[]>(`/pharmacy/allowances/patient/${patientId}`),
  dispenseAllowance: (allowanceId: string, quantity: number, inventoryId: string) =>
    post<Raw>("/pharmacy/allowances/dispense", { allowanceId, quantity, inventoryId }),

  /* ---------------- NEW: Referrals ---------------- */
  getReferrals: () => request<Raw[]>("/referrals"),
  createReferral: (body: {
    patientId: string; targetType: ReferralTarget; targetFacilityId: string; targetDepartmentId?: string;
    patientConsent: boolean; urgency: string; clinicalNoteEn?: string; clinicalNoteAr?: string;
    testPanel?: string; medicationEn?: string; medicationAr?: string; departmentEn?: string; departmentAr?: string;
  }) => post<Raw>("/referrals", body),
  actOnReferral: (
    id: string,
    status: "ACCEPTED" | "REJECTED" | "IN_PROGRESS" | "COMPLETED",
    extra: { responseNoteEn?: string; responseNoteAr?: string; resultSummaryEn?: string; resultSummaryAr?: string } = {}
  ) => patch<Raw>(`/referrals/${id}/status`, { status, ...extra }),
  cancelReferral: (id: string) => request<Raw>(`/referrals/${id}`, { method: "DELETE" }),
  getReferralPatientFile: (id: string) => request<Raw>(`/referrals/${id}/patient-file`),

  /* ---------------- facilities ---------------- */
  listFacilityDirectory: (q: { type?: FacilityType; governorate?: string; q?: string; includeInactive?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (q.type) qs.set("type", q.type);
    if (q.governorate) qs.set("governorate", q.governorate);
    if (q.q) qs.set("q", q.q);
    if (q.includeInactive) qs.set("includeInactive", "true");
    const s = qs.toString();
    return request<FacilityInfo[]>(`/facilities${s ? `?${s}` : ""}`);
  },
  getMyFacility: () => request<FacilityInfo | null>("/facilities/mine"),
  createFacility: (body: Partial<FacilityInfo> & { type: FacilityType; nameEn: string; nameAr: string }) => post<FacilityInfo>("/facilities", body),
  updateFacility: (id: string, body: Partial<Omit<FacilityInfo, "id" | "type" | "departments">>) => patch<FacilityInfo>(`/facilities/${id}`, body),
  addFacilityDepartment: (facilityId: string, body: { nameEn: string; nameAr: string }) => post<FacilityDepartment>(`/facilities/${facilityId}/departments`, body),
  updateFacilityDepartment: (id: string, body: { nameEn?: string; nameAr?: string; isActive?: boolean }) => patch<FacilityDepartment>(`/facilities/departments/${id}`, body),

  /* ---------------- NEW: Advanced Lab ---------------- */
  orderLabSample: (body: { patientId: string; panelEn: string; panelAr: string; sampleTypeEn: string; sampleTypeAr: string; priority?: "ROUTINE" | "URGENT" | "STAT"; targetLabUserId?: string }) => post<Raw>("/lab/samples", body),
  getLabReagents: () => request<Raw[]>("/lab/reagents"),
  createLabReagent: (body: any) => post<Raw>("/lab/reagents", body),
  updateLabReagent: (id: string, body: any) => patch<Raw>(`/lab/reagents/${id}`, body),
  deleteLabReagent: (id: string) => request<Raw>(`/lab/reagents/${id}`, { method: "DELETE" }),
  getLabInstruments: () => request<Raw[]>("/lab/instruments"),
  createLabInstrument: (body: any) => post<Raw>("/lab/instruments", body),
  addLabCalibration: (id: string, body: { result: string; notes?: string }) => post<Raw>(`/lab/instruments/${id}/calibrations`, body),
  getLabCalibrations: (id: string) => request<Raw[]>(`/lab/instruments/${id}/calibrations`),
  getLabAnalytics: () => request<Raw>("/lab/analytics"),
  getRadiologyUploads: (patientId: string) => request<Raw[]>(`/lab/radiology?patientId=${patientId}`),
  getRadiologyOne: (id: string) => request<Raw>(`/lab/radiology/${id}`),
  uploadRadiology: (body: any) => post<Raw>("/lab/radiology", body),
  deleteRadiology: (id: string) => request<Raw>(`/lab/radiology/${id}`, { method: "DELETE" }),

  /* ---------------- NEW: Advanced Hospital ---------------- */
  createErIntake: (body: { patientId: string; arrivalEn: string; arrivalAr: string; complaintEn: string; complaintAr: string; acuity: number; areaEn: string; areaAr: string; vitals?: any }) => post<Raw>("/hospital/er", body),
  setErStatus: (id: string, status: string) => patch<Raw>(`/hospital/er/${id}/status`, { status }),
  getBloodBank: () => request<Raw[]>("/hospital/blood-bank"),
  createBloodUnit: (body: any) => post<Raw>("/hospital/blood-bank", body),
  updateBloodUnit: (id: string, body: any) => patch<Raw>(`/hospital/blood-bank/${id}`, body),
  getOrCases: () => request<Raw[]>("/hospital/or-cases"),
  createOrCase: (body: any) => post<Raw>("/hospital/or-cases", body),
  updateOrCase: (id: string, body: any) => patch<Raw>(`/hospital/or-cases/${id}`, body),
  getHospitalCompliance: () => request<Raw>("/hospital/compliance"),

  /* ---------------- NEW: Advanced Analytics ---------------- */
  getAnalyticsOverview: () => request<Raw>("/analytics/overview"),
  getAnalyticsUhia: () => request<Raw>("/analytics/uhia"),
  getAnalyticsGis: () => request<Raw>("/analytics/gis"),
  getAnalyticsFraud: () => request<Raw>("/analytics/fraud"),
  getAnalyticsDrugIntel: () => request<Raw>("/analytics/drug-intelligence"),
  getAnalyticsFacility: () => request<Raw>("/analytics/facility-capacity"),
  getQuadMinistries: () => request<Raw>("/analytics/quad-ministries"),
  dispatchStrategicDirective: (body: { governorate: string; severity: "ELEVATED" | "CRITICAL"; titleAr: string; titleEn: string; messageAr: string; messageEn: string }) =>
    post<Raw>("/analytics/strategic-directive", body),

  /* ---------------- Ministry AI service (Phase 3) ---------------- */
  getUnassignedRecords: () => request<UnassignedSummary>("/admin/unassigned-records"),
  assignRecords: (facilityId: string, kind: string) => post<{ kind: string; assigned: number }>("/admin/unassigned-records/assign", { facilityId, kind }),
  setRecommendationFollowUp: (id: string, status: "OPEN" | "IN_PROGRESS" | "DONE" | "REJECTED", note?: string) =>
    patch<unknown>(`/ai/recommendations/${encodeURIComponent(id)}/follow-up`, { status, note }),
  getAiStatus: () => request<AiStatus>("/ai/status"),
  getAiOverview: () => request<AiOverview>("/ai/overview"),
  getAiAlerts: () => request<AiAlertsResponse>("/ai/alerts"),
  getAiForecast: (q: { governorate?: string; syndrome?: string; horizon?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.governorate) p.set("governorate", q.governorate);
    if (q.syndrome) p.set("syndrome", q.syndrome);
    if (q.horizon) p.set("horizon", String(q.horizon));
    const qs = p.toString();
    return request<AiForecast>(`/ai/forecast${qs ? `?${qs}` : ""}`);
  },
  getAiRecommendations: () => request<{ period: AiPeriod; recommendations: AiRecommendation[]; dataNotice: AiDataNotice }>("/ai/recommendations"),
  askAi: (question: string, locale: "ar" | "en" = "ar") => post<AiAnswer>("/ai/ask", { question, locale }),
  getAiWeeklyReport: () => request<AiWeeklyReport>("/ai/reports/weekly"),

  /* ---------------- NEW: NFC Emergency Verification & Hardware Binding ---------------- */
  verifyNfcCard: (token: string, uid?: string) =>
    post<Raw>("/nfc-cards/verify", uid ? { token, uid } : { token }),
  prepareHardwareNfcCard: (body: {
    patientId: string;
    uid: string;
    cardType: "MIFARE_1K" | "MIFARE_UL";
    replaceExisting?: boolean;
  }) =>
    post<{
      cardId: string;
      uid: string;
      cardType: "MIFARE_1K" | "MIFARE_UL";
      token: string;
      keyVersion: number;
      keyA?: string;
      keyB?: string;
    }>("/nfc-cards/hardware/prepare", body),
  confirmHardwareNfcCard: (body: {
    cardId: string;
    uid: string;
    verified: boolean;
    locked?: boolean;
  }) =>
    post<{
      cardId: string;
      status: string;
      patientId: string;
      cardType: string | null;
      keyVersion: number;
      printedAt: string;
    }>("/nfc-cards/hardware/confirm", body),
  getHardwareReadKey: (uid: string) =>
    post<{ keyVersion: number; cardType: string | null; keyA: string | null }>(
      "/nfc-cards/hardware/read-key",
      { uid },
    ),
  getEmergencyReadKey: (uid: string) =>
    post<{ keyVersion: number; cardType: string | null; keyA: string | null }>(
      "/nfc-cards/verify-key",
      { uid },
    ),
  getHardwareUnlockKey: (uid: string) =>
    post<{ uid: string; keyB: string }>("/nfc-cards/hardware/unlock-key", { uid }),
  scanHardwareNfcCard: (body: {
    uid: string;
    token: string;
    cardType?: string;
  }) =>
    post<{
      verified: boolean;
      uidMatched: boolean;
      cardId: string;
      cardType: string | null;
      portalScope: string;
      route: string;
      scannedAt: string;
      patient: {
        id: string;
        mti: string;
        fullNameEn: string;
        fullNameAr: string;
        sex: string;
        birthDate: string;
        bloodType: string | null;
        governorate: string | null;
        insuranceActive: boolean;
      };
      roleSummary: Record<string, unknown>;
    }>("/nfc-cards/scan", body),
  printNfcCard: (patientId: string) => post<{ cardId: string; token: string }>("/nfc-cards/print", { patientId }),
  replaceNfcCard: (patientId: string) => post<{ cardId: string; token: string }>("/nfc-cards/replace", { patientId }),
  getPatientNfcCards: (patientId: string) => request<Raw[]>(`/nfc-cards/patient/${patientId}`),
  revokeNfcCard: (id: string, revokeReason: string) => patch<Raw>(`/nfc-cards/${id}/revoke`, { revokeReason }),

  getNotifications: () => request<Raw[]>("/notifications"),
  markNotificationRead: (id: string) => request<Raw>(`/notifications/${id}/read`, { method: "PATCH" }),
  markAllNotificationsRead: () => post<{ ok: boolean }>("/notifications/read-all"),
  testSelfNotification: () => post<Raw>("/notifications/test-self"),
  triggerEmergencyAlert: (body: { severity: "CRITICAL" | "URGENT"; location: string; patientMti?: string; details: string }) =>
    post<{ ok: boolean; dispatchedCount: number; timestamp: string }>("/notifications/emergency-alert", body),
};

/* ---------------- Ministry AI types ---------------- */
export type AiLevel = "CRITICAL" | "HIGH" | "WATCH";
export interface AiPeriod { from: string; to: string }
export interface AiDataNotice { mode: string; synthetic: boolean; liveSignalsIncluded: number; liveCapacityGovernorates?: number; liveSupplyClasses?: number; noticeAr: string; noticeEn: string; dataUntil: string }
export interface AiNamed { code: string; ar: string; en: string }
export interface AiAlert {
  id: string;
  level: AiLevel;
  governorate: AiNamed & { lat: number; lng: number };
  syndrome: { key: string; ar: string; en: string };
  observed7d: number;
  expected7d: number;
  excess7d: number;
  pctAboveExpected: number;
  zScore: number;
  cusum: number;
  weekOverWeekPct: number;
  onset: string | null;
  score: number;
  ownerAr: string;
  ownerEn: string;
}
export interface AiCapacityRow {
  governorate: AiNamed;
  beds: number;
  icuBeds: number;
  bedOccupancyPct: number;
  icuOccupancyPct: number | null;
  trend14dPctPoints: number | null;
  projected14dPct: number | null;
  freeBeds: number;
  level: AiLevel | null;
  /** live = real MNIS hospitals, synthetic = modelled. */
  source: "live" | "synthetic";
}
export interface AiSupplyRow {
  key: string; ar: string; en: string;
  stockUnits: number; dailyUseRecent: number; dailyUseForecast: number;
  demandChangePct: number | null; daysOfCover: number | null; level: AiLevel | null;
  source: "live" | "synthetic";
}
export interface AiRecommendation {
  id: string;
  priority: "CRITICAL" | "HIGH" | "MEDIUM";
  category: "OUTBREAK" | "SUPPLY" | "CAPACITY" | "STRUCTURAL";
  horizon: string;
  target: string;
  titleAr: string; titleEn: string;
  rationaleAr: string; rationaleEn: string;
  actionsAr: string[]; actionsEn: string[];
  ownerAr: string; ownerEn: string;
  timeframeAr: string; timeframeEn: string;
  followUp?: { status: "OPEN" | "IN_PROGRESS" | "DONE" | "REJECTED"; note?: string | null; updatedAt?: string };
}
export interface AiKpis {
  signalsLast7d: number;
  signalsPrev7d: number;
  weekOverWeekPct: number;
  alerts: Record<AiLevel, number>;
  governoratesOnAlert: number;
  capacityHotspots: number;
  drugsAtRisk: number;
  nationalBeds: number;
  nationalBedOccupancyPct: number;
  nationalIcuOccupancyPct: number;
}
export interface AiSyndromeTrend {
  key: string; ar: string; en: string;
  lastWeek: number; previousWeek: number; sameWeekLastYear: number;
  weekOverWeekPct: number; yearOverYearPct: number; nextWeekForecast: number;
}
export interface AiGovernorateRank extends AiNamed {
  lat: number; lng: number; riskIndex: number; alerts: number; topAlert: string | null;
  signalsPer100kWeek: number; bedOccupancyPct: number;
}
export interface AiModelAccuracy {
  holdoutDays: number; meanWape: number; accuracyPct: number;
  bySyndrome: { syndrome: string; ar: string; en: string; wape: number; intervalCoverage: number }[];
}
export interface AiLlmStatus { provider: string; model: string; available: boolean; reason?: string }
export interface AiStatus { configured: boolean; reachable: boolean; llm?: AiLlmStatus; dataMode?: string }
export interface AiOverview {
  period: AiPeriod;
  kpis: AiKpis;
  alerts: AiAlert[];
  recommendations: AiRecommendation[];
  governorates: AiGovernorateRank[];
  syndromeTrends: AiSyndromeTrend[];
  modelAccuracy: AiModelAccuracy;
  llm: AiLlmStatus;
  dataNotice: AiDataNotice;
}
export interface AiAlertsResponse { period: AiPeriod; alerts: AiAlert[]; capacity: AiCapacityRow[]; supply: AiSupplyRow[]; dataNotice: AiDataNotice }
export interface AiForecast {
  governorate: string | null;
  syndrome: string | null;
  history: { date: string; actual: number; expected: number }[];
  forecast: { date: string; mean: number; lower: number; upper: number }[];
  summary: { lastWeek: number; previousWeek: number; nextWeekForecast: number; nextWeekChangePct: number };
  accuracy: { wape: number; intervalCoverage: number; holdoutDays: number };
  dataNotice: AiDataNotice;
}
export interface AiAnswer {
  question: string;
  answer: string;
  mode: "llm" | "rules";
  model: string | null;
  facts: string[];
  unverifiedNumbers: string[];
  fallbackReason?: string;
  dataNotice: AiDataNotice;
}
export interface AiWeeklyReport {
  titleAr: string; titleEn: string;
  period: AiPeriod;
  generatedAt: string;
  executiveSummary: { text: string; mode: "llm" | "rules"; model: string | null };
  kpis: AiKpis;
  alerts: AiAlert[];
  syndromeTrends: AiSyndromeTrend[];
  governorateRanking: AiGovernorateRank[];
  capacity: AiCapacityRow[];
  supply: AiSupplyRow[];
  recommendations: AiRecommendation[];
  modelAccuracy: AiModelAccuracy;
  dataNotice: AiDataNotice;
  methodology: string[];
}

/* ---------------- Pharmacy dispensing ---------------- */
export interface StockOption {
  id: string;
  nameEn: string;
  nameAr: string;
  quantity: number;
  unitCost: number | null;
  batchNo: string | null;
  expiryDate: string | null;
  score: number;
  enough: boolean;
}
export interface StockOptionsItem {
  itemId: string;
  nameEn: string;
  nameAr: string;
  quantity: number;
  options: StockOption[];
}

/* ---------------- Admin: unassigned records ---------------- */
export interface UnassignedSummary {
  records: { kind: string; count: number; labelEn: string; labelAr: string; facilityTypes: FacilityType[] }[];
  staffWithoutFacility: number;
}
