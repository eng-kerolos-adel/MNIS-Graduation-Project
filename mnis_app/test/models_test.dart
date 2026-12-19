// The app must survive partial or older API payloads without crashing.
import 'package:flutter_test/flutter_test.dart';
import 'package:mnis_app/core/models/models.dart';

void main() {
  group('EmergencyCard', () {
    test('round-trips through the offline JSON copy', () {
      final card = EmergencyCard.fromJson({
        'mti': 'MTI-1',
        'fullNameEn': 'Sara',
        'fullNameAr': 'سارة',
        'sex': 'FEMALE',
        'birthDate': '1990-05-01T00:00:00.000Z',
        'bloodType': 'O+',
        'allergies': [
          {'en': 'Penicillin', 'ar': 'بنسلين'},
        ],
        'chronicConditions': <dynamic>[],
        'organDonor': true,
      });
      final again = EmergencyCard.fromJson(card.toJson());
      expect(again.fullName.ar, 'سارة');
      expect(again.allergies.single.en, 'Penicillin');
      expect(again.organDonor, isTrue);
      expect(again.age, greaterThan(30));
    });

    test('falls back to safe defaults for missing fields', () {
      final card = EmergencyCard.fromJson({});
      expect(card.mti, '—');
      expect(card.bloodType, '—');
      expect(card.allergies, isEmpty);
      expect(card.age, 0);
    });
  });

  group('PrescriptionModel', () {
    test('derives the code and parses the physician', () {
      final rx = PrescriptionModel.fromJson({
        'id': 'abcdef123456',
        'status': 'DISPENSED',
        'createdAt': '2026-12-01T10:00:00.000Z',
        'physician': {'fullNameEn': 'Dr. Omar', 'fullNameAr': 'د. عمر'},
      });
      expect(rx.code, 'abcdef12');
      expect(rx.physicianName?.ar, 'د. عمر');
      expect(rx.physicianSpeciality, isNull);
      expect(rx.items, isEmpty);
      expect(rx.canRequestRenewal, isTrue);
    });
  });
}
