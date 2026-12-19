// Referrals and pharmacy choice as the citizen app reads them from the API.
import 'package:flutter_test/flutter_test.dart';
import 'package:mnis_app/core/models/models.dart';

void main() {
  test('a referral carries its facility, department, result and consent', () {
    final r = ReferralModel.fromJson({
      'id': 'ref-1',
      'target': 'HOSPITAL',
      'urgency': 'CRITICAL',
      'status': 'COMPLETED',
      'reasonEn': 'Chest pain',
      'reasonAr': 'ألم بالصدر',
      'createdAt': '2026-12-19T10:00:00.000Z',
      'completedAt': '2026-12-19T12:00:00.000Z',
      'consentAt': '2026-12-19T10:00:00.000Z',
      'resultSummaryEn': 'Stent placed',
      'resultSummaryAr': 'تم تركيب دعامة',
      'canWithdrawConsent': false,
      'sender': {'fullNameEn': 'Dr. Omar', 'fullNameAr': 'د. عمر'},
      'targetFacility': {
        'id': 'f1',
        'type': 'HOSPITAL',
        'nameEn': 'Cairo Heart',
        'nameAr': 'مستشفى القلب',
        'city': 'Nasr City',
        'addressAr': 'شارع عباس العقاد',
      },
      'targetDepartment': {'nameEn': 'Cardiology', 'nameAr': 'القلب'},
    });
    expect(r.status, ReferralStatus.completed);
    expect(r.isOpen, isFalse);
    expect(r.facility!.name.ar, 'مستشفى القلب');
    expect(r.facility!.place(true), 'Nasr City — شارع عباس العقاد');
    expect(r.department!.ar, 'القلب');
    expect(r.result!.ar, 'تم تركيب دعامة');
    expect(r.consentAt, isNotNull);
  });

  test('an older referral without a facility still shows its department text', () {
    final r = ReferralModel.fromJson({
      'id': 'ref-2',
      'status': 'IN_PROGRESS',
      'departmentEn': 'ER',
      'departmentAr': 'الطوارئ',
      'createdAt': '2026-12-19T10:00:00.000Z',
    });
    expect(r.facility, isNull);
    expect(r.department!.ar, 'الطوارئ');
    expect(r.isOpen, isTrue);
    expect(r.canWithdrawConsent, isFalse);
  });

  test('the pharmacy can be changed only before dispensing', () {
    PrescriptionModel rx(String status) => PrescriptionModel.fromJson({
          'id': 'abcdef123456',
          'status': status,
          'createdAt': '2026-12-01T10:00:00.000Z',
          'pharmacy': {'id': 'p1', 'type': 'PHARMACY', 'nameEn': 'Seif', 'nameAr': 'سيف'},
        });
    expect(rx('SIGNED').canChangePharmacy, isTrue);
    expect(rx('VERIFIED').canChangePharmacy, isTrue);
    expect(rx('DISPENSED').canChangePharmacy, isFalse);
    expect(rx('SIGNED').pharmacy!.name.ar, 'سيف');
  });
}
