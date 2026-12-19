// Offline cache of medical lists (prescriptions, lab results, appointments):
// shown when there is no signal, never used to hide server errors, wiped on logout.
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:mnis_app/core/network/api_client.dart';
import 'package:mnis_app/core/network/api_exception.dart';
import 'package:mnis_app/core/network/mnis_repository.dart';
import 'package:mnis_app/core/storage/secure_session_store.dart';

final _rx = [
  {
    'id': 'rx-00000001',
    'diagnosisEn': 'Hypertension',
    'diagnosisAr': 'ارتفاع ضغط الدم',
    'status': 'SIGNED',
    'createdAt': '2026-12-01T10:00:00.000Z',
    'items': <dynamic>[],
  },
];

MnisRepository _repo(Future<http.Response> Function(http.Request) handler) =>
    MnisRepository(ApiClient.withHttpClient(MockClient(handler)));

http.Response _json(Object body, [int status = 200]) => http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      status,
      headers: {'content-type': 'application/json'},
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('a successful load is saved for offline use', () async {
    final list = await _repo((_) async => _json(_rx)).prescriptions();
    expect(list.single.diagnosis.ar, 'ارتفاع ضغط الدم');
    expect(
      await SecureSessionStore.instance.readOfflineCache('prescriptions'),
      isNotNull,
    );
  });

  test('without signal the last saved copy is shown', () async {
    await _repo((_) async => _json(_rx)).prescriptions();
    final offline = _repo((_) async => throw const SocketLikeException());
    final list = await offline.prescriptions();
    expect(list.single.id, 'rx-00000001');
  });

  test('without signal and nothing saved, the network error surfaces', () async {
    final offline = _repo((_) async => throw const SocketLikeException());
    await expectLater(
      offline.labResults(),
      throwsA(isA<ApiException>().having((e) => e.isNetworkError, 'network', true)),
    );
  });

  test('server errors are never hidden behind the cache', () async {
    await _repo((_) async => _json(_rx)).prescriptions();
    final forbidden = _repo((_) async => _json({'message': 'FORBIDDEN'}, 403));
    await expectLater(
      forbidden.prescriptions(),
      throwsA(isA<ApiException>().having((e) => e.statusCode, 'status', 403)),
    );
  });

  test('logout wipes the offline medical lists but keeps the emergency card', () async {
    final store = SecureSessionStore.instance;
    for (final name in SecureSessionStore.offlineCacheNames) {
      await store.writeOfflineCache(name, '[]');
    }
    await store.cacheEmergencyCardJson('{}');
    await store.clearSession();
    for (final name in SecureSessionStore.offlineCacheNames) {
      expect(await store.readOfflineCache(name), isNull);
    }
    expect(await store.readEmergencyCardJson(), '{}');
  });
}

class SocketLikeException implements Exception {
  const SocketLikeException();
}
