import 'dart:convert';

import '../models/appointment_models.dart';
import '../models/models.dart';
import '../storage/secure_session_store.dart';
import 'api_client.dart';
import 'api_exception.dart';

/// One typed method per backend endpoint the citizen app uses. Screens never
/// call [ApiClient] directly — everything goes through here so the JSON shape
/// only has to be understood in one place.
class MnisRepository {
  MnisRepository(this._api);
  final ApiClient _api;

  Map<String, dynamic> _asMap(dynamic j) => (j as Map).cast<String, dynamic>();
  List<Map<String, dynamic>> _asList(dynamic j) =>
      (j as List).map((e) => (e as Map).cast<String, dynamic>()).toList();

  /// GETs a list and keeps the last good copy (encrypted, wiped on logout) so
  /// the screen still opens without signal. Only a network failure falls back
  /// to the copy; server errors (401/403/...) are never masked.
  Future<List<Map<String, dynamic>>> _offlineList(
    String path,
    String cacheName,
  ) async {
    try {
      final list = await _api.get(path, _asList);
      await SecureSessionStore.instance
          .writeOfflineCache(cacheName, jsonEncode(list));
      return list;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      final cached = await SecureSessionStore.instance.readOfflineCache(cacheName);
      if (cached == null) rethrow;
      return _asList(jsonDecode(cached));
    }
  }

  // ── Auth ───────────────────────────────────────────────────────────────
  Future<({String accessToken, String? refreshToken, SessionUser user})>
      login(String nationalId, String password) async {
    final res = await _api.post(
      '/auth/login',
      {'identifier': nationalId, 'password': password},
      _asMap,
    );
    return (
      accessToken: res['accessToken'] as String,
      refreshToken: res['refreshToken'] as String?,
      user: SessionUser.fromJson(_asMap(res['user'])),
    );
  }

  Future<({String accessToken, String? refreshToken})> refresh(
    String refreshToken,
  ) async {
    final res =
        await _api.post('/auth/refresh', {'refreshToken': refreshToken}, _asMap);
    return (
      accessToken: res['accessToken'] as String,
      refreshToken: res['refreshToken'] as String?,
    );
  }

  Future<void> logout(String? refreshToken) => _api.post(
        '/auth/logout',
        {if (refreshToken != null) 'refreshToken': refreshToken},
        (_) => null,
      );

  Future<SessionUser> me() async =>
      SessionUser.fromJson(await _api.get('/auth/me', _asMap));

  Future<void> changePassword(String current, String next) => _api.post(
        '/auth/change-password',
        {'currentPassword': current, 'newPassword': next},
        (_) => null,
      );

  // ── Citizen record ────────────────────────────────────────────────────
  Future<PatientProfile> profile() async =>
      PatientProfile.fromJson(await _api.get('/me/profile', _asMap));

  Future<PatientProfile> updateOrganDonor(bool organDonor) async =>
      PatientProfile.fromJson(
        await _api.patch('/me/profile', {'organDonor': organDonor}, _asMap),
      );

  Future<EmergencyCard> emergencyCard() async =>
      EmergencyCard.fromJson(await _api.get('/me/card', _asMap));

  Future<List<PrescriptionModel>> prescriptions() async =>
      (await _offlineList('/me/prescriptions', 'prescriptions'))
          .map(PrescriptionModel.fromJson)
          .toList();

  Future<List<LabResultPanel>> labResults() async =>
      (await _offlineList('/me/lab-results', 'labResults'))
          .map(LabResultPanel.fromJson)
          .toList();

  Future<List<VisitModel>> visits() async =>
      (await _api.get('/me/visits', _asList)).map(VisitModel.fromJson).toList();

  // ── Appointments ──────────────────────────────────────────────────────
  Future<List<AppointmentModel>> appointments() async =>
      (await _offlineList('/me/appointments', 'appointments'))
          .map(AppointmentModel.fromJson)
          .toList();

  Future<AppointmentModel> requestAppointment({
    required DateTime preferredDate,
    required String reason,
    String? doctorId,
    String? labId,
    String? preferredTime,
    AppointmentType type = AppointmentType.clinic,
    String? testPanel,
  }) async =>
      AppointmentModel.fromJson(await _api.post(
        '/me/appointments',
        {
          'preferredDate': preferredDate.toIso8601String(),
          if (preferredTime != null) 'preferredTime': preferredTime,
          'reason': reason,
          if (doctorId != null) 'doctorId': doctorId,
          if (labId != null) 'labId': labId,
          'type': (type == AppointmentType.lab || type == AppointmentType.radiology) ? 'LAB' : 'CLINIC',
          if (testPanel != null) 'testPanel': testPanel,
        },
        _asMap,
      ));

  Future<List<LabFacilityOption>> labs({
    double? lat,
    double? lng,
    String? governorate,
    bool strictGeo = false,
  }) async {
    final q = <String>[
      if (lat != null) 'lat=$lat',
      if (lng != null) 'lng=$lng',
      if (governorate != null && governorate.isNotEmpty)
        'governorate=${Uri.encodeQueryComponent(governorate)}',
      if (strictGeo) 'strictGeo=true',
    ].join('&');
    final path = q.isEmpty ? '/schedule/labs' : '/schedule/labs?$q';
    return (await _api.get(path, _asList))
        .map(LabFacilityOption.fromJson)
        .toList();
  }

  Future<List<String>> doctorSlots(String doctorId, String dateYmd) async {
    final rows = await _api.get('/schedule/doctors/$doctorId/slots?date=$dateYmd', _asList);
    return rows
        .map((e) => (e['slotStart'] as String?) ?? '')
        .where((s) => s.isNotEmpty)
        .toList();
  }

  // ── Citizen-uploaded documents ──────────────────────────────────────────
  // ── Facilities, referrals & pharmacy choice ────────────────────────────
  Future<List<FacilityModel>> facilities({String? type, String? q}) async {
    final qs = <String, String>{
      if (type != null) 'type': type,
      if (q != null && q.trim().isNotEmpty) 'q': q.trim(),
    };
    final query = qs.isEmpty ? '' : '?${Uri(queryParameters: qs).query}';
    return (await _api.get('/facilities$query', _asList))
        .map(FacilityModel.fromJson)
        .toList();
  }

  Future<List<ReferralModel>> referrals() async =>
      (await _offlineList('/referrals/mine', 'referrals'))
          .map(ReferralModel.fromJson)
          .toList();

  Future<void> withdrawReferralConsent(String id) =>
      _api.post('/referrals/$id/withdraw-consent', const {}, (_) {});

  Future<void> changePrescriptionPharmacy(String id, String pharmacyId) =>
      _api.patch('/prescriptions/$id/pharmacy', {'pharmacyId': pharmacyId},
          (_) {});

  Future<List<DocumentModel>> documents() async =>
      (await _api.get('/me/documents', _asList)).map(DocumentModel.fromJson).toList();

  Future<({String mimeType, String fileBase64})> documentFile(String id) async {
    final j = await _api.get('/me/documents/$id', _asMap);
    return (mimeType: j['mimeType'] as String, fileBase64: j['fileBase64'] as String);
  }

  Future<DocumentModel> uploadDocument({
    required String label,
    required String mimeType,
    required String fileBase64,
  }) async {
    // Calculate fileSizeBytes roughly from base64
    final fileSizeBytes = (fileBase64.length * 0.75).toInt();
    return DocumentModel.fromJson(await _api.post(
      '/me/documents',
      {'label': label, 'mimeType': mimeType, 'fileBase64': fileBase64, 'fileSizeBytes': fileSizeBytes},
      _asMap,
    ));
  }

  Future<void> cancelAppointment(String id) =>
      _api.delete('/me/appointments/$id', (_) => null);

  Future<List<DoctorOption>> doctors({
    double? lat,
    double? lng,
    String? governorate,
    bool strictGeo = false,
  }) async {
    final q = <String>[
      if (lat != null) 'lat=$lat',
      if (lng != null) 'lng=$lng',
      if (governorate != null && governorate.isNotEmpty)
        'governorate=${Uri.encodeQueryComponent(governorate)}',
      if (strictGeo) 'strictGeo=true',
    ].join('&');
    final path = q.isEmpty ? '/schedule/doctors' : '/schedule/doctors?$q';
    return (await _api.get(path, _asList)).map(DoctorOption.fromJson).toList();
  }

  Future<Map<String, dynamic>> resolveLocation(double lat, double lng) =>
      _api.get('/schedule/resolve-location?lat=$lat&lng=$lng', _asMap);

  // ── Prescription renewals ────────────────────────────────────────────
  Future<List<RenewalRequestModel>> renewals() async =>
      (await _api.get('/me/renewals', _asList))
          .map(RenewalRequestModel.fromJson)
          .toList();

  Future<void> requestRenewal(String prescriptionId) => _api.post(
        '/me/renewals',
        {'prescriptionId': prescriptionId},
        (_) => null,
      );

  // ── Share with a doctor ───────────────────────────────────────────────
  Future<ShareCode> createShare() async =>
      ShareCode.fromJson(await _api.post('/me/share-token', {}, _asMap));

  // ── Sovereign Summary Hub (Referrals, Radiology, Chronic, Access Log)
  Future<Map<String, dynamic>> summaryHub() async =>
      _api.get('/me/summary-hub', _asMap);

  // ── Notifications ─────────────────────────────────────────────────────
  Future<List<AppNotification>> notifications() async =>
      (await _api.get('/notifications', _asList))
          .map(AppNotification.fromJson)
          .toList();

  Future<void> markNotificationRead(String id) =>
      _api.patch('/notifications/$id/read', {}, (_) => null);

  // ── Firebase Bridge & Push Tokens ─────────────────────────────────────
  Future<String> fetchFirebaseCustomToken() async {
    final res = await _api.post('/auth/firebase-token', {}, _asMap);
    return res['token'] as String;
  }

  Future<void> registerPushToken(String token, String platform) =>
      _api.post(
        '/notifications/token',
        {'token': token, 'platform': platform},
        (_) => null,
      );

  Future<void> unregisterPushToken(String token) =>
      _api.delete(
        '/notifications/token',
        (_) => null,
        body: {'token': token},
      );

  Future<Map<String, dynamic>> fetchPhoneStatus() =>
      _api.get('/auth/phone-status', _asMap);

  Future<Map<String, dynamic>> verifyPhone(String firebaseIdToken) =>
      _api.post(
        '/auth/verify-phone',
        {'firebaseIdToken': firebaseIdToken},
        _asMap,
      );

  // ── Periodic Medication Reminders (Dispensed Prescriptions) ───────────
  Future<List<MedicationReminderModel>> medicationReminders() async =>
      (await _api.get('/me/medication-reminders', _asList))
          .map(MedicationReminderModel.fromJson)
          .toList();

  Future<MedicationReminderModel> updateMedicationReminder(
    String id, {
    bool? isActive,
    List<String>? scheduleTimes,
  }) async =>
      MedicationReminderModel.fromJson(await _api.patch(
        '/me/medication-reminders/$id',
        {
          if (isActive != null) 'isActive': isActive,
          if (scheduleTimes != null) 'scheduleTimes': scheduleTimes,
        },
        _asMap,
      ));

  Future<MedicationReminderModel> markMedicationDoseTaken(String id) async =>
      MedicationReminderModel.fromJson(
        await _api.post('/me/medication-reminders/$id/taken', {}, _asMap),
      );
}


