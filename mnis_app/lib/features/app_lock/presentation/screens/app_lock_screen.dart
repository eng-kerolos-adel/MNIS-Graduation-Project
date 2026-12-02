import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:local_auth/local_auth.dart';

import '../../../../core/l10n/app_localizations.dart';
import '../../../../core/models/models.dart';
import '../../../../core/providers/app_lock_provider.dart';
import '../../../../core/providers/session_provider.dart';
import '../../../../core/router/app_router.dart';
import '../../../../core/theme/app_typography.dart';
import '../../../../core/utils/biometric_enrollment.dart';
import '../../../../core/utils/providers.dart';
import '../../../../core/utils/shared_widgets.dart';
import '../../../../core/widgets/liquid_glass.dart';

/// The single real implementation of biometric authentication in the app.
/// Reached two ways:
///  1. From the splash screen, right after a session was silently restored
///     from the stored refresh token (the normal "reopen the app" path).
///  2. From the login screen's "unlock with biometric" button, when no
///     session is currently loaded (e.g. the silent restore failed because
///     there was no signal at launch) — in that case this screen performs
///     the restore itself once the fingerprint/face check passes.
/// Also re-shown automatically whenever the app returns from the background
/// (see AppLifecycleGate in main.dart), so it behaves like a real app lock
/// and not a one-time gate.
class AppLockScreen extends ConsumerStatefulWidget {
  const AppLockScreen({super.key});

  @override
  ConsumerState<AppLockScreen> createState() => _AppLockScreenState();
}

class _AppLockScreenState extends ConsumerState<AppLockScreen> {
  final _localAuth = LocalAuthentication();
  bool _checking = false;
  bool _failed = false;
  BiometricCapabilities _bioCaps = const BiometricCapabilities(
    available: false,
    hasFace: false,
    hasFingerprint: false,
  );

  @override
  void initState() {
    super.initState();
    _loadCaps();
    WidgetsBinding.instance.addPostFrameCallback((_) => _attempt());
  }

  Future<void> _loadCaps() async {
    final caps = await getBiometricCapabilities(_localAuth);
    if (mounted) setState(() => _bioCaps = caps);
  }

  Future<void> _attempt() async {
    if (_checking) return;
    setState(() {
      _checking = true;
      _failed = false;
    });
    final isAr = ref.read(localeProvider).languageCode == 'ar';
    final caps = await getBiometricCapabilities(_localAuth);
    if (mounted) setState(() => _bioCaps = caps);
    final bioLabel = caps.label(isAr);
    final ok = await authenticateWithBiometrics(
      _localAuth,
      reason: isAr
          ? 'أثبت هويتك عبر $bioLabel لفتح تطبيق MNIS'
          : 'Verify with $bioLabel to unlock MNIS',
    );

    if (!mounted) return;

    if (!ok) {
      setState(() {
        _checking = false;
        _failed = true;
      });
      return;
    }

    // Already-restored session (the normal splash path) → just unlock.
    final current = ref.read(sessionControllerProvider).value;
    if (current != null) {
      ref.read(appUnlockedProvider.notifier).state = true;
      if (mounted) {
        context.go(
          current.mustChangePassword
              ? AppRoutes.changePassword
              : current.requiresPhoneVerification
                  ? AppRoutes.verifyPhone
                  : AppRoutes.home,
        );
      }
      return;
    }

    // No session yet (reached from the login screen's biometric button) —
    // first try restoring the stored refresh token, else sign in using the
    // hardware-encrypted biometric credentials saved at enrollment.
    SessionUser? restored;
    try {
      restored =
          await ref.read(sessionControllerProvider.notifier).loginWithBiometric();
    } catch (_) {
      restored = null;
    }
    if (!mounted) return;
    if (restored == null) {
      setState(() {
        _checking = false;
        _failed = true;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(AppLocalizations.of(context).biometricNoSession)),
      );
      return;
    }
    ref.read(appUnlockedProvider.notifier).state = true;
    context.go(
      restored.mustChangePassword
          ? AppRoutes.changePassword
          : restored.requiresPhoneVerification
              ? AppRoutes.verifyPhone
              : AppRoutes.home,
    );
  }

  Future<void> _usePasswordInstead() async {
    await ref.read(sessionControllerProvider.notifier).logout();
    if (mounted) context.go(AppRoutes.login);
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final isAr = ref.watch(localeProvider).languageCode == 'ar';

    return PopScope(
      // You cannot "back" your way past the lock screen — the only way out
      // is a successful unlock or explicitly switching to password sign-in.
      canPop: false,
      child: Scaffold(
        backgroundColor: cs.surface,
        body: LiquidGlassAmbientBackdrop(
          child: SafeArea(
            child: Directionality(
              textDirection: isAr ? TextDirection.rtl : TextDirection.ltr,
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 380),
                    child: LiquidGlassSurface(
                      borderRadius: 28,
                      blurSigma: 22.0,
                      lightOpacity: 0.36,
                      darkOpacity: 0.38,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 24, vertical: 32),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const MnisShieldLogo(size: 64),
                          const SizedBox(height: 24),
                          Text(l.appLockedTitle,
                              style: AppTypography.headlineMd
                                  .copyWith(color: cs.onSurface),
                              textAlign: TextAlign.center),
                          const SizedBox(height: 8),
                          Text(l.appLockedSubtitle,
                              style: AppTypography.bodyMd
                                  .copyWith(color: cs.onSurfaceVariant),
                              textAlign: TextAlign.center),
                          const SizedBox(height: 32),
                          GestureDetector(
                            onTap: _checking ? null : _attempt,
                            child: LiquidGlassSurface(
                              borderRadius: 48,
                              blurSigma: 18.0,
                              tintColor: _failed
                                  ? cs.errorContainer
                                  : cs.secondaryContainer,
                              lightOpacity: 0.30,
                              darkOpacity: 0.34,
                              padding: EdgeInsets.zero,
                              child: SizedBox(
                                width: 96,
                                height: 96,
                                child: _checking
                                    ? Padding(
                                        padding: const EdgeInsets.all(28),
                                        child: CircularProgressIndicator(
                                            strokeWidth: 2.5,
                                            color: cs.secondary),
                                      )
                                    : Icon(
                                        _failed
                                            ? Icons.lock_outline_rounded
                                            : (_bioCaps.hasFace &&
                                                    !_bioCaps.hasFingerprint
                                                ? Icons.face_rounded
                                                : Icons.fingerprint_rounded),
                                        size: 48,
                                        color:
                                            _failed ? cs.error : cs.secondary,
                                      ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            _failed
                                ? l.biometricFailed
                                : '${l.tapToUnlock} (${_bioCaps.label(ref.watch(localeProvider).languageCode == "ar")})',
                            style: AppTypography.labelLg.copyWith(
                                color:
                                    _failed ? cs.error : cs.onSurfaceVariant),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 32),
                          TextButton(
                            onPressed: _usePasswordInstead,
                            child: Text(l.usePasswordInstead,
                                style: AppTypography.labelLg
                                    .copyWith(color: cs.secondary)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
