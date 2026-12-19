import 'models.dart';

/// A hospital, clinic, pharmacy, lab or radiology center from the national directory.
class FacilityModel {
  final String id;
  final String type;
  final Bilingual name;
  final String? governorate;
  final String? city;
  final Bilingual? address;
  final String? phone;

  const FacilityModel({
    required this.id,
    required this.type,
    required this.name,
    this.governorate,
    this.city,
    this.address,
    this.phone,
  });

  factory FacilityModel.fromJson(Map<String, dynamic> j) => FacilityModel(
        id: j['id'] as String,
        type: (j['type'] as String?) ?? 'PHARMACY',
        name: Bilingual.of({'en': j['nameEn'], 'ar': j['nameAr']}),
        governorate: j['governorate'] as String?,
        city: j['city'] as String?,
        address: (j['addressEn'] != null || j['addressAr'] != null)
            ? Bilingual.of({'en': j['addressEn'], 'ar': j['addressAr']})
            : null,
        phone: j['phone'] as String?,
      );

  /// "City — address" for a list subtitle.
  String place(bool isAr) => [
        city,
        if (address != null) (isAr ? address!.ar : address!.en),
      ].whereType<String>().where((s) => s.trim().isNotEmpty).join(' — ');
}

enum ReferralStatus { pending, accepted, inProgress, completed, rejected, cancelled }

ReferralStatus _referralStatusFrom(String? raw) => switch (raw) {
      'ACCEPTED' => ReferralStatus.accepted,
      'IN_PROGRESS' => ReferralStatus.inProgress,
      'COMPLETED' => ReferralStatus.completed,
      'REJECTED' => ReferralStatus.rejected,
      'CANCELLED' => ReferralStatus.cancelled,
      _ => ReferralStatus.pending,
    };

/// One of the citizen's referrals: where to go, its status, result, and consent.
class ReferralModel {
  final String id;
  final String target;
  final String urgency;
  final ReferralStatus status;
  final Bilingual reason;
  final String? testPanel;
  final FacilityModel? facility;
  final Bilingual? department;
  final Bilingual? doctorName;
  final Bilingual? result;
  final Bilingual? responseNote;
  final DateTime createdAt;
  final DateTime? acceptedAt;
  final DateTime? startedAt;
  final DateTime? completedAt;
  final DateTime? consentAt;
  final DateTime? consentRevokedAt;
  final bool canWithdrawConsent;

  const ReferralModel({
    required this.id,
    required this.target,
    required this.urgency,
    required this.status,
    required this.reason,
    required this.createdAt,
    required this.canWithdrawConsent,
    this.testPanel,
    this.facility,
    this.department,
    this.doctorName,
    this.result,
    this.responseNote,
    this.acceptedAt,
    this.startedAt,
    this.completedAt,
    this.consentAt,
    this.consentRevokedAt,
  });

  bool get isOpen =>
      status == ReferralStatus.pending ||
      status == ReferralStatus.accepted ||
      status == ReferralStatus.inProgress;

  static Bilingual? _bi(dynamic en, dynamic ar) =>
      (en == null && ar == null) ? null : Bilingual.of({'en': en, 'ar': ar});

  factory ReferralModel.fromJson(Map<String, dynamic> j) {
    final sender = j['sender'] as Map?;
    final dept = j['targetDepartment'] as Map?;
    final fac = j['targetFacility'];
    return ReferralModel(
      id: j['id'] as String,
      target: (j['target'] as String?) ?? 'HOSPITAL',
      urgency: (j['urgency'] as String?) ?? 'ROUTINE',
      status: _referralStatusFrom(j['status'] as String?),
      reason: Bilingual.of({'en': j['reasonEn'], 'ar': j['reasonAr']}),
      testPanel: j['testPanel'] as String?,
      facility: fac is Map ? FacilityModel.fromJson(fac.cast<String, dynamic>()) : null,
      department: dept != null
          ? _bi(dept['nameEn'], dept['nameAr'])
          : _bi(j['departmentEn'], j['departmentAr']),
      doctorName: sender != null ? _bi(sender['fullNameEn'], sender['fullNameAr']) : null,
      result: _bi(j['resultSummaryEn'], j['resultSummaryAr']),
      responseNote: _bi(j['responseNoteEn'], j['responseNoteAr']),
      createdAt: parseDate(j['createdAt']) ?? DateTime.now(),
      acceptedAt: parseDate(j['acceptedAt']),
      startedAt: parseDate(j['startedAt']),
      completedAt: parseDate(j['completedAt']),
      consentAt: parseDate(j['consentAt']),
      consentRevokedAt: parseDate(j['consentRevokedAt']),
      canWithdrawConsent: (j['canWithdrawConsent'] as bool?) ?? false,
    );
  }
}
