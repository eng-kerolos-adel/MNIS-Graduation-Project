"use client";

import { useCallback } from "react";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { ApiError } from "./client";

const MESSAGES: Record<string, { en: string; ar: string }> = {
  NO_PATIENTS_WAITING: { en: "No patients are waiting", ar: "لا يوجد مرضى بالانتظار" },
  INSUFFICIENT_ROLE: { en: "You don't have permission for this action", ar: "ليست لديك صلاحية لهذا الإجراء" },
  INVALID_STATE_TRANSITION: { en: "This step is no longer available (someone else may have acted)", ar: "هذه الخطوة لم تعد متاحة (ربما تم تنفيذها من مستخدم آخر)" },
  BED_NOT_AVAILABLE: { en: "That bed is no longer available", ar: "هذا السرير لم يعد متاحاً" },
  DUAL_SIGNOFF_REQUIRED: { en: "A different lab specialist must verify these results", ar: "يجب أن يعتمد النتائج أخصائي معمل آخر" },
  RX_SIGNATURE_TAMPERED: { en: "Prescription digital signature verification failed", ar: "فشل التحقق من الختم الرقمي المشفر للروشتة" },
  ALREADY_EXISTS: { en: "Already exists", ar: "موجود بالفعل" },
  ACCOUNT_ALREADY_EXISTS: { en: "This citizen already has an account", ar: "هذا المواطن لديه حساب بالفعل" },
  INVALID_OR_EXPIRED_CODE: { en: "Invalid or expired code", ar: "الكود غير صحيح أو منتهي" },
  INVALID_CREDENTIALS: { en: "Incorrect ID/email or password", ar: "بيانات الدخول غير صحيحة" },
  TOO_MANY_REQUESTS: { en: "Too many attempts, try again in a minute", ar: "محاولات كثيرة، حاول بعد دقيقة" },
  PRIMARY_AND_SECONDARY_EMAIL_MUST_DIFFER: { en: "Primary and secondary staff emails must be different", ar: "يجب اختلاف البريد الإلكتروني للموظف الأول عن الموظف الثاني" },
  PRIMARY_EMAIL_ALREADY_EXISTS: { en: "Primary staff email is already registered", ar: "البريد الإلكتروني للموظف الأول مسجل بالفعل" },
  SECONDARY_EMAIL_ALREADY_EXISTS: { en: "Secondary staff email is already registered", ar: "البريد الإلكتروني للموظف الثاني مسجل بالفعل" },
  APPOINTMENT_NOT_CONFIRMED_FOR_CHECKIN: { en: "Appointment must be confirmed before clinic check-in", ar: "يجب تأكيد الموعد أولاً قبل تسجيل حضور المريض" },
  LAB_RECEPTION_CANNOT_ENTER_OR_VERIFY_RESULTS: { en: "Lab receptionists cannot enter or verify diagnostic test results", ar: "صلاحية استقبال المعمل لا تسمح بإدخال أو اعتماد النتائج" },
  OUT_OF_FACILITY_SCOPE: { en: "This record belongs to another facility", ar: "هذا السجل يخص منشأة طبية أخرى" },
  ER_CASE_ALREADY_CLOSED: { en: "This ER case is already admitted or discharged", ar: "حالة الطوارئ تم إغلاقها أو تسكينها بالفعل" },
  CANNOT_DEACTIVATE_SELF: { en: "You cannot deactivate your own admin account", ar: "لا يمكنك تعطيل حسابك الإداري الحالي" },
  INVALID_BLOOD_UNIT_STATE: { en: "This blood unit is expired or already used/discarded", ar: "كيس الدم منتهي الصلاحية أو تم استخدامه/إعدامه بالفعل" },
  FLAG_ALREADY_REVIEWED: { en: "This clinical flag was already reviewed", ar: "تمت مراجعة هذا التنبيه السريري مسبقاً" },
  CLAIM_ALREADY_EXISTS: { en: "An insurance claim already exists for this prescription", ar: "توجد مطالبة تأمينية مسجلة بالفعل لهذه الروشتة" },
  ALLOWANCE_PERIOD_EXPIRED: { en: "This chronic allowance period has expired", ar: "انتهت صلاحية فترة الحصة الشهرية الحالية" },
  NOT_YOUR_PRESCRIPTION: { en: "Only the prescribing physician can perform this action", ar: "هذا الإجراء متاح للطبيب مُصدر الروشتة فقط" },
  INVALID_PHONE_NUMBER: { en: "Invalid Egyptian/E.164 mobile number (e.g. 01012345678)", ar: "رقم الهاتف غير صالح (مثال: 01012345678)" },
  NO_PHONE_REGISTERED: { en: "No mobile number is registered for this citizen yet", ar: "لا يوجد رقم هاتف مسجل لهذا المواطن بعد" },
  PHONE_MISMATCH: { en: "Verified SMS phone does not match the reception-registered number", ar: "الرقم الذي تم التحقق منه لا يطابق رقم الهاتف المسجل لدى الاستقبال" },
  INVALID_FIREBASE_TOKEN: { en: "Invalid or expired SMS verification token", ar: "رمز تأكيد الهاتف غير صالح أو منتهي الصلاحية" },
  FIREBASE_NOT_CONFIGURED: { en: "Firebase service is not configured on the server", ar: "خدمة Firebase غير مفعلة على الخادم حالياً" },
  FIREBASE_CUSTOM_TOKEN_UNAVAILABLE: { en: "Firebase custom token minting is not enabled", ar: "خدمة المزامنة اللحظية لـ Firebase غير مفعلة حالياً" },
  PHONE_ALREADY_USED: { en: "This mobile number is already registered to another citizen", ar: "رقم الهاتف مسجّل بالفعل لمواطن آخر في المنظومة — لا يمكن تكرار رقم الهاتف" },
  PHONE_VERIFICATION_REQUIRED: { en: "Citizen must confirm their mobile number via SMS first", ar: "يجب على المواطن تأكيد رقم هاتفه عبر رسالة SMS أولاً" },
  NO_ACCOUNT_FOR_PATIENT: { en: "Citizen does not have a mobile account yet", ar: "المواطن لا يملك حساب تطبيق حتى الآن" },
  INVALID_MFA_CODE: { en: "Incorrect verification code", ar: "رمز التحقق غير صحيح" },
  MFA_SMS_EXPIRED: { en: "The code expired — request a new one", ar: "انتهت صلاحية الرمز — اطلب رمزاً جديداً" },
  MFA_CHALLENGE_EXPIRED: { en: "Verification timed out — sign in again", ar: "انتهت مهلة التحقق — سجّل الدخول من جديد" },
  MFA_PROOF_REQUIRED: { en: "Enter the SMS code or a recovery code", ar: "أدخل رمز الرسالة أو رمز استرداد" },
  PATIENT_CONSENT_REQUIRED: { en: "The patient's consent is required for this referral", ar: "يلزم موافقة المريض على هذا التحويل" },
  FACILITY_NOT_AVAILABLE: { en: "This facility is not available", ar: "هذه المنشأة غير متاحة حالياً" },
  FACILITY_WRONG_TYPE: { en: "This facility can't receive this kind of referral", ar: "هذه المنشأة لا تستقبل هذا النوع من التحويلات" },
  FACILITY_EXISTS: { en: "A facility with this name already exists", ar: "توجد منشأة بنفس الاسم" },
  DEPARTMENT_EXISTS: { en: "This department already exists", ar: "هذا القسم موجود بالفعل" },
  DEPARTMENT_NOT_FOUND: { en: "This department is not available", ar: "هذا القسم غير متاح" },
  DEPARTMENTS_HOSPITAL_ONLY: { en: "Only hospitals have departments", ar: "الأقسام متاحة للمستشفيات فقط" },
  REFERRAL_OTHER_FACILITY: { en: "This referral belongs to another facility", ar: "هذا التحويل يخص منشأة أخرى" },
  REFERRAL_WRONG_ROLE: { en: "Your role can't handle this referral", ar: "دورك لا يسمح بالتعامل مع هذا التحويل" },
  REFERRAL_INVALID_TRANSITION: { en: "This step isn't allowed at the referral's current status", ar: "هذه الخطوة غير مسموحة في حالة التحويل الحالية" },
  REFERRAL_CHANGED_RETRY: { en: "The referral was just updated by someone else; refresh and retry", ar: "تم تحديث التحويل للتو من مستخدم آخر، حدّث الصفحة وحاول مرة أخرى" },
  REFERRAL_CANNOT_CANCEL: { en: "This referral can no longer be cancelled", ar: "لا يمكن إلغاء هذا التحويل الآن" },
  REFERRAL_CLOSED: { en: "This referral is closed", ar: "هذا التحويل مغلق" },
  RESULT_SUMMARY_REQUIRED: { en: "Write the result before completing", ar: "اكتب النتيجة قبل إنهاء التحويل" },
  CONSENT_CANNOT_WITHDRAW: { en: "Consent can't be withdrawn once the referral is being carried out", ar: "لا يمكن سحب الموافقة بعد بدء تنفيذ التحويل" },
  RX_ASSIGNED_TO_OTHER_PHARMACY: { en: "This prescription is assigned to another pharmacy; the patient can change it from the app", ar: "هذه الروشتة مخصصة لصيدلية أخرى، ويمكن للمريض تغييرها من التطبيق" },
  RX_PHARMACY_LOCKED: { en: "The pharmacy can't be changed at this stage", ar: "لا يمكن تغيير الصيدلية في هذه المرحلة" },
  SAMPLE_OTHER_LAB: { en: "This sample belongs to another lab", ar: "هذه العينة تخص معملاً آخر" },
  MFA_PHONE_IN_USE: { en: "This number is already used for another staff account", ar: "هذا الرقم مستخدم لحساب موظف آخر" },
  MFA_STAFF_ONLY: { en: "Two-step verification is for staff accounts", ar: "التحقق بخطوتين متاح لحسابات الكوادر فقط" },
  MFA_NOT_ENABLED: { en: "Two-step verification is not on", ar: "التحقق بخطوتين غير مفعّل" },
  SMS_SEND_FAILED: { en: "Couldn't send the text message — try again", ar: "تعذّر إرسال الرسالة — حاول مرة أخرى" },
  AI_SERVICE_UNAVAILABLE: { en: "The ministry AI service is not reachable right now", ar: "خدمة الذكاء الاصطناعي للوزارة غير متاحة حالياً" },
  UNKNOWN_GOVERNORATE: { en: "Unknown governorate", ar: "محافظة غير معروفة" },
  UNKNOWN_SYNDROME: { en: "Unknown disease group", ar: "مجموعة مرضية غير معروفة" },
  NO_DELETION_REQUEST_PENDING: { en: "No pending deletion request exists for this citizen", ar: "لا يوجد طلب حذف معلّق لهذا المواطن" },
};

/** Returns a handler that turns any thrown error into a localized toast. */
export function useApiError() {
  const { locale } = useLocale();
  const { push } = useToast();
  return useCallback(
    (e: unknown) => {
      const code = e instanceof ApiError ? e.code : "NETWORK";
      const known = MESSAGES[code] ?? (e instanceof ApiError && e.status === 429 ? MESSAGES.TOO_MANY_REQUESTS : undefined);
      push(
        "error",
        known ? known[locale] : locale === "ar" ? "تعذّر تنفيذ العملية" : "Action failed",
        known ? undefined : code === "NETWORK" ? (locale === "ar" ? "تعذّر الاتصال بالخادم" : "Could not reach the server") : code
      );
    },
    [locale, push]
  );
}
