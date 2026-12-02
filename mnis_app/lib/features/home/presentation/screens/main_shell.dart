import 'dart:async';
import 'dart:ui' show PointerDeviceKind;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/firebase/firebase_messaging_service.dart';
import '../../../../core/firebase/firebase_remote_config_service.dart';
import '../../../../core/l10n/app_localizations.dart';
import '../../../../core/services/medication_reminder_service.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/biometric_enrollment.dart';
import '../../../../core/utils/providers.dart';
import '../../../../core/providers/data_providers.dart';
import '../../../../core/providers/notifications_provider.dart';
import '../../../../core/providers/session_provider.dart';
import '../../../../core/models/models.dart';
import '../../../../core/router/app_router.dart';
import '../../../../core/widgets/liquid_glass.dart';

class MainShell extends ConsumerStatefulWidget {
  final StatefulNavigationShell shell;
  final List<Widget> children;
  const MainShell({
    super.key,
    required this.shell,
    required this.children,
  });

  @override
  ConsumerState<MainShell> createState() => _MainShellState();
}

class _MainShellState extends ConsumerState<MainShell> {
  StreamSubscription<RemoteMessage>? _fgSub;
  StreamSubscription<String>? _routeSub;
  Timer? _syncTimer;
  bool _checkedBiometricPrompt = false;
  late final PageController _pageController;
  bool _programmaticJump = false;

  @override
  void initState() {
    super.initState();
    _pageController = PageController(initialPage: widget.shell.currentIndex);
    _syncTimer = Timer(const Duration(milliseconds: 600), () {
      if (mounted) unawaited(_syncMedicationReminders());
    });
    _fgSub = FirebaseMessagingService.instance.onForegroundMessage.listen((msg) {
      ref.invalidate(notificationsProvider);
      if (msg.data['type'] == 'PRESCRIPTION_DISPENSED' ||
          msg.data['type'] == 'MEDICATION_REMINDER') {
        ref.invalidate(medicationRemindersProvider);
        unawaited(_syncMedicationReminders());
      }
    });

    _routeSub = FirebaseMessagingService.instance.onNavigateRoute.listen((route) {
      if (mounted) AppRoutes.navigate(context, route);
    });
  }

  @override
  void didUpdateWidget(covariant MainShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    final target = widget.shell.currentIndex;
    if (target != oldWidget.shell.currentIndex && _pageController.hasClients) {
      final currentPage = _pageController.page?.round() ?? target;
      if (currentPage != target) {
        _programmaticJump = true;
        _pageController
            .animateToPage(
              target,
              duration: const Duration(milliseconds: 280),
              curve: Curves.easeOutCubic,
            )
            .whenComplete(() => _programmaticJump = false);
      }
    }
  }

  Future<void> _syncMedicationReminders() async {
    try {
      await MedicationReminderService.instance.initialize();
      final list = await ref.read(repositoryProvider).medicationReminders();
      final isAr = mounted ? ref.read(localeProvider).languageCode == 'ar' : true;
      await MedicationReminderService.instance
          .syncReminders(list, isAr: isAr);
    } catch (_) {}
  }

  @override
  void dispose() {
    _syncTimer?.cancel();
    _fgSub?.cancel();
    _routeSub?.cancel();
    _pageController.dispose();
    super.dispose();
  }

  void _selectTab(int index) {
    if (widget.shell.currentIndex == index) {
      AppRoutes.scrollTabToTop(index);
      return;
    }
    HapticFeedback.selectionClick();
    widget.shell.goBranch(index);
  }

  @override
  Widget build(BuildContext context) {
    // Enforce mandatory security & SMS verification gates on every shell build.
    final currentUser = ref.watch(sessionControllerProvider).value;
    if (currentUser != null && currentUser.mustChangePassword) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) context.go(AppRoutes.changePassword);
      });
      return const SizedBox.shrink();
    }
    if (currentUser != null && currentUser.requiresPhoneVerification) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) context.go(AppRoutes.verifyPhone);
      });
      return const SizedBox.shrink();
    }
    if (currentUser != null && !_checkedBiometricPrompt) {
      _checkedBiometricPrompt = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) {
          unawaited(
            promptBiometricEnrollmentIfEligible(context, ref, currentUser.id),
          );
        }
      });
    }

    // A refresh failure anywhere in the app (expired/stolen session) clears
    // sessionControllerProvider; bounce straight back to the login screen.
    ref.listen<AsyncValue<SessionUser?>>(sessionControllerProvider, (prev, next) {
      final wasSignedIn = prev?.value != null;
      final signedOutNow = !next.isLoading && next.value == null;
      if (wasSignedIn && signedOutNow) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (context.mounted) context.go(AppRoutes.login);
        });
      }
    });
    final l = AppLocalizations.of(context);
    final locale = ref.watch(localeProvider);
    final isAr = locale.languageCode == 'ar';
    final rc = FirebaseRemoteConfigService.instance;

    final navItems = [
      (icon: Icons.home_rounded, label: l.navHome),
      (icon: Icons.folder_shared_rounded, label: l.navMedical),
      (icon: Icons.biotech_rounded, label: l.navLab),
      (icon: Icons.medication_rounded, label: l.navRx),
      (icon: Icons.qr_code_2_rounded, label: l.navQr),
    ];

    return PopScope(
      canPop: widget.shell.currentIndex == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && widget.shell.currentIndex != 0) {
          HapticFeedback.lightImpact();
          widget.shell.goBranch(0);
        }
      },
      child: Directionality(
        textDirection: isAr ? TextDirection.rtl : TextDirection.ltr,
        child: Scaffold(
          extendBody: true,
          backgroundColor: Colors.transparent,
          body: LiquidGlassAmbientBackdrop(
            child: Column(
            children: [
              if (rc.maintenanceMode)
                SafeArea(
                  bottom: false,
                  child: Container(
                    width: double.infinity,
                    color: Colors.amber.shade100,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    child: Row(
                      children: [
                        Icon(Icons.warning_amber_rounded,
                            size: 18, color: Colors.amber.shade900),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            isAr
                                ? rc.maintenanceMessageAr
                                : rc.maintenanceMessageEn,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: Colors.amber.shade900,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              Expanded(
                child: ScrollConfiguration(
                  behavior: const MaterialScrollBehavior().copyWith(
                    dragDevices: const {
                      PointerDeviceKind.touch,
                      PointerDeviceKind.mouse,
                      PointerDeviceKind.trackpad,
                    },
                  ),
                  child: RepaintBoundary(
                    child: PageView.builder(
                      controller: _pageController,
                      physics: const BouncingScrollPhysics(
                        parent: AlwaysScrollableScrollPhysics(),
                      ),
                      itemCount: widget.children.length,
                      onPageChanged: (index) {
                        if (_programmaticJump) return;
                        if (index != widget.shell.currentIndex) {
                          HapticFeedback.selectionClick();
                          widget.shell.goBranch(index);
                        }
                      },
                      itemBuilder: (context, index) => _KeepAliveBranchPage(
                        key: ValueKey('mnis_tab_branch_$index'),
                        child: widget.children[index],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          ),
          bottomNavigationBar: SafeArea(
            top: false,
            child: Center(
              heightFactor: 1.0,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: _AppleLiquidGlassDock(
                  items: navItems,
                  currentIndex: widget.shell.currentIndex,
                  pageController: _pageController,
                  isAr: isAr,
                  onSelectTab: _selectTab,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

typedef _DockNavItem = ({
  IconData icon,
  String label,
});

class _AppleLiquidGlassDock extends StatefulWidget {
  final List<_DockNavItem> items;
  final int currentIndex;
  final PageController pageController;
  final bool isAr;
  final ValueChanged<int> onSelectTab;

  const _AppleLiquidGlassDock({
    required this.items,
    required this.currentIndex,
    required this.pageController,
    required this.isAr,
    required this.onSelectTab,
  });

  @override
  State<_AppleLiquidGlassDock> createState() => _AppleLiquidGlassDockState();
}

class _AppleLiquidGlassDockState extends State<_AppleLiquidGlassDock>
    with SingleTickerProviderStateMixin {
  static const _spring = SpringDescription(
    mass: 1.0,
    stiffness: 320.0,
    damping: 22.0,
  );

  late final AnimationController _springCtrl;
  bool _isScrubbing = false;
  double _scrubPage = 0.0;
  int _lastScrubTab = 0;

  @override
  void initState() {
    super.initState();
    _scrubPage = widget.currentIndex.toDouble();
    _lastScrubTab = widget.currentIndex;
    _springCtrl = AnimationController.unbounded(
      vsync: this,
      value: widget.currentIndex.toDouble(),
    );
  }

  @override
  void didUpdateWidget(covariant _AppleLiquidGlassDock oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Let widget.pageController drive tab-change slides smoothly without racing _springCtrl.
    if (widget.currentIndex != oldWidget.currentIndex &&
        !_isScrubbing &&
        _springCtrl.isAnimating) {
      _springCtrl.stop();
    }
  }

  @override
  void dispose() {
    _springCtrl.dispose();
    super.dispose();
  }

  double _pageFromLocalDx(double dx, double width) {
    if (width <= 0 || widget.items.length <= 1) return 0.0;
    final norm = (dx / width).clamp(0.0, 1.0);
    final dirNorm = widget.isAr ? (1.0 - norm) : norm;
    // Map center of first/last slot cleanly across [0, n - 1]
    final slotSpan = 1.0 / widget.items.length;
    final adjusted =
        ((dirNorm - slotSpan * 0.5) / (1.0 - slotSpan)).clamp(0.0, 1.0);
    return adjusted * (widget.items.length - 1);
  }

  void _handleScrubStart(DragStartDetails details, double width) {
    _springCtrl.stop();
    final nextPage = _pageFromLocalDx(details.localPosition.dx, width);
    final nearest = nextPage.round().clamp(0, widget.items.length - 1);
    setState(() {
      _isScrubbing = true;
      _scrubPage = nextPage;
      _lastScrubTab = nearest;
    });
    if (nearest != widget.currentIndex) {
      HapticFeedback.selectionClick();
      widget.onSelectTab(nearest);
    }
  }

  void _handleScrubUpdate(DragUpdateDetails details, double width) {
    if (!_isScrubbing) return;
    final nextPage = _pageFromLocalDx(details.localPosition.dx, width);
    final nearest = nextPage.round().clamp(0, widget.items.length - 1);
    setState(() {
      _scrubPage = nextPage;
    });
    if (nearest != _lastScrubTab) {
      _lastScrubTab = nearest;
      HapticFeedback.selectionClick();
      widget.onSelectTab(nearest);
    }
  }

  void _handleScrubEnd(DragEndDetails details, double width) {
    if (!_isScrubbing) return;
    final target = _scrubPage.round().clamp(0, widget.items.length - 1);
    final vx = (details.velocity.pixelsPerSecond.dx / (width > 0 ? width : 320)) *
        (widget.items.length - 1) *
        (widget.isAr ? -1.0 : 1.0);
    setState(() {
      _isScrubbing = false;
    });
    _springCtrl.animateWith(
      SpringSimulation(_spring, _scrubPage, target.toDouble(), vx.clamp(-6.0, 6.0)),
    );
    if (target != widget.currentIndex) {
      widget.onSelectTab(target);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final maxIdx = (widget.items.length - 1).toDouble();

    return LayoutBuilder(
      builder: (context, constraints) {
        final dockWidth = constraints.maxWidth - 24;
        return GestureDetector(
          behavior: HitTestBehavior.translucent,
          onHorizontalDragStart: (d) => _handleScrubStart(d, dockWidth),
          onHorizontalDragUpdate: (d) => _handleScrubUpdate(d, dockWidth),
          onHorizontalDragEnd: (d) => _handleScrubEnd(d, dockWidth),
          onHorizontalDragCancel: () {
            if (_isScrubbing) {
              setState(() => _isScrubbing = false);
              _springCtrl.animateWith(
                SpringSimulation(
                    _spring, _scrubPage, widget.currentIndex.toDouble(), 0.0),
              );
            }
          },
          child: LiquidGlassSurface(
            borderRadius: 31,
            blurSigma: 22.0,
            margin: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
            lightOpacity: 0.18,
            darkOpacity: 0.24,
            child: SizedBox(
              height: 60,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: AnimatedBuilder(
                      animation:
                          Listenable.merge([_springCtrl, widget.pageController]),
                      builder: (context, _) {
                        final double displayPage;
                        final double stretch;
                        if (_isScrubbing) {
                          displayPage = _scrubPage.clamp(0.0, maxIdx);
                          stretch = 1.0;
                        } else if (_springCtrl.isAnimating) {
                          displayPage = _springCtrl.value.clamp(0.0, maxIdx);
                          stretch =
                              (_springCtrl.velocity.abs() / 5.5).clamp(0.0, 1.0);
                        } else if (widget.pageController.hasClients) {
                          displayPage = (widget.pageController.page ??
                                  widget.currentIndex.toDouble())
                              .clamp(0.0, maxIdx);
                          stretch = ((displayPage - displayPage.round()).abs() *
                                  2.0)
                              .clamp(0.0, 1.0);
                        } else {
                          displayPage = widget.currentIndex.toDouble();
                          stretch = 0.0;
                        }

                        final dynamicLightX = (-0.65 +
                                (displayPage - maxIdx * 0.5) *
                                    (widget.isAr ? -0.14 : 0.14))
                            .clamp(-0.95, 0.95);
                        final alignX = (widget.isAr ? -1.0 : 1.0) *
                            (-1.0 +
                                (2.0 *
                                    displayPage /
                                    (maxIdx > 0 ? maxIdx : 1.0)));

                        return FractionallySizedBox(
                          widthFactor: 1 / widget.items.length,
                          heightFactor: 1.0,
                          alignment: Alignment(alignX, 0),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 2, vertical: 1),
                            child: Transform.scale(
                              scaleX: 1.0 + stretch * 0.13,
                              scaleY:
                                  1.0 + (_isScrubbing ? 0.08 : stretch * 0.05),
                              child: RepaintBoundary(
                                child: LiquidGlassPill(
                                  borderRadius: 24,
                                  accentColor: cs.primary,
                                  lightOffset: Offset(dynamicLightX, -0.78),
                                  elevatedLens: true,
                                  child: const SizedBox.expand(),
                                ),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                  Row(
                    children: List.generate(widget.items.length, (i) {
                      final selected = widget.currentIndex == i;
                      final item = widget.items[i];
                      return Expanded(
                        child: Material(
                          color: Colors.transparent,
                          child: InkWell(
                            borderRadius: BorderRadius.circular(24),
                            onTap: () => widget.onSelectTab(i),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  _DockTabIcon(
                                    index: i,
                                    icon: item.icon,
                                    selected: selected,
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    item.label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontFamily: 'Cairo',
                                      fontSize: 10,
                                      fontWeight: selected
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                      color: selected
                                          ? cs.primary
                                          : cs.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      );
                    }),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _KeepAliveBranchPage extends StatefulWidget {
  final Widget child;
  const _KeepAliveBranchPage({super.key, required this.child});

  @override
  State<_KeepAliveBranchPage> createState() => _KeepAliveBranchPageState();
}

class _DockTabIcon extends ConsumerWidget {
  final int index;
  final IconData icon;
  final bool selected;

  const _DockTabIcon({
    required this.index,
    required this.icon,
    required this.selected,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cs = Theme.of(context).colorScheme;
    final alertDot = index == 2 &&
        (ref.watch(labResultsProvider).value?.any((p) => p.hasAbnormal) ??
            false);
    final badgeCount = index == 3
        ? (ref
                .watch(medicationRemindersProvider)
                .value
                ?.where((r) => r.isActive && r.daysRemaining > 0)
                .length ??
            0)
        : 0;

    return Stack(
      clipBehavior: Clip.none,
      children: [
        Icon(
          icon,
          size: 23,
          color: selected ? cs.primary : cs.onSurfaceVariant,
        ),
        if (alertDot)
          Positioned(
            top: -2,
            right: -4,
            child: Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(
                color: cs.error,
                shape: BoxShape.circle,
                border: Border.all(
                  color: cs.surface,
                  width: 1.5,
                ),
              ),
            ),
          )
        else if (badgeCount > 0)
          Positioned(
            top: -4,
            right: -8,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
              decoration: BoxDecoration(
                color: AppColors.secondary,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                '$badgeCount',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 9,
                  fontWeight: FontWeight.w700,
                  height: 1.1,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _KeepAliveBranchPageState extends State<_KeepAliveBranchPage>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return widget.child;
  }
}


