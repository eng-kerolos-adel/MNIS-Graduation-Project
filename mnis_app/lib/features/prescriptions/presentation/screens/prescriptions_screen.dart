import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart' hide TextDirection;
import 'package:share_plus/share_plus.dart';

import '../../../../core/l10n/app_localizations.dart';
import '../../../../core/models/appointment_models.dart';
import '../../../../core/models/models.dart';
import '../../../../core/providers/data_providers.dart';
import '../../../../core/providers/session_provider.dart';
import '../../../../core/router/app_router.dart';
import '../../../../core/services/medication_reminder_service.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_typography.dart';
import '../../../../core/utils/error_messages.dart';
import '../../../../core/utils/providers.dart';
import '../../../../core/utils/shared_widgets.dart';
import '../../../../core/widgets/account_sheet.dart';
import '../../../../core/widgets/async_view.dart';
import '../../../../core/widgets/liquid_glass.dart';
import '../../../../core/widgets/patient_avatar.dart';
import '../../../../core/widgets/responsive_center.dart';

enum _Filter { all, awaitingPharmacy, dispensed, rejected }

class PrescriptionsScreen extends ConsumerStatefulWidget {
  const PrescriptionsScreen({super.key});

  @override
  ConsumerState<PrescriptionsScreen> createState() =>
      _PrescriptionsScreenState();
}

class _PrescriptionsScreenState extends ConsumerState<PrescriptionsScreen> {
  _Filter _filter = _Filter.all;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final cs = Theme.of(context).colorScheme;
    final locale = ref.watch(localeProvider);
    final isAr = locale.languageCode == 'ar';
    final rxAsync = ref.watch(prescriptionsProvider);
    final profileAsync = ref.watch(profileProvider);
    final renewalsAsync = ref.watch(renewalsProvider);
    final remindersAsync = ref.watch(medicationRemindersProvider);

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Directionality(
        textDirection: isAr ? TextDirection.rtl : TextDirection.ltr,
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(prescriptionsProvider);
            ref.invalidate(renewalsProvider);
            ref.invalidate(medicationRemindersProvider);
            await ref
                .read(prescriptionsProvider.future)
                .catchError((_) => <PrescriptionModel>[]);
          },
          child: CustomScrollView(
            controller: AppRoutes.tabScrollController(3),
            physics: const AlwaysScrollableScrollPhysics(
              parent: BouncingScrollPhysics(),
            ),
            slivers: [
              SliverAppBar(
                pinned: true,
                backgroundColor: Colors.transparent,
                surfaceTintColor: Colors.transparent,
                elevation: 0,
                scrolledUnderElevation: 0,
                flexibleSpace: const LiquidGlassAppBarBackground(),
                title: Row(
                  children: [
                    const MnisShieldLogo(size: 28),
                    const SizedBox(width: 8),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('MNIS',
                            style: AppTypography.headlineSm
                                .copyWith(color: cs.primary, height: 1)),
                        Text(isAr ? 'الروشتات' : 'Prescriptions',
                            style: AppTypography.labelSm
                                .copyWith(color: cs.onSurface)),
                      ],
                    ),
                  ],
                ),
                actions: [
                  GestureDetector(
                    onTap: () => showAccountSheet(context, ref),
                    child: Container(
                      margin: const EdgeInsets.only(left: 8, right: 4),
                      child: PatientAvatar(
                        url: profileAsync.value?.photoUrl,
                        size: 32,
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                  ),
                ],
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                sliver: SliverList(
                  delegate: SliverChildListDelegate([
                    ResponsiveCenter(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const SizedBox(height: 12),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.start,
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color:
                                      cs.secondaryContainer.withOpacity(0.45),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Icon(Icons.medication_rounded,
                                    size: 22, color: cs.primary),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(l.prescriptionsTitle,
                                        style: AppTypography.headlineSm
                                            .copyWith(color: cs.primary)),
                                    Text(l.prescriptionsSub,
                                        style: AppTypography.labelSm.copyWith(
                                            color: cs.onSurfaceVariant)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 14),
                          AsyncValueView<PatientProfile>(
                            value: profileAsync,
                            isAr: isAr,
                            loadingHeight: 70,
                            builder: (context, patient) => _SafetyCheckBanner(
                                l: l,
                                cs: cs,
                                isAr: isAr,
                                allergies: patient.allergies,
                                locale: locale),
                          ),
                          const SizedBox(height: 12),
                          remindersAsync.when(
                            data: (reminders) {
                              if (reminders.isEmpty) {
                                return const SizedBox.shrink();
                              }
                              unawaited(MedicationReminderService.instance
                                  .syncReminders(reminders, isAr: isAr));
                              return Column(
                                children: [
                                  _MedicationRemindersPanel(
                                    reminders: reminders,
                                    isAr: isAr,
                                    onToggle: (rem, active) async {
                                      await ref
                                          .read(repositoryProvider)
                                          .updateMedicationReminder(
                                            rem.id,
                                            isActive: active,
                                          );
                                      ref.invalidate(
                                          medicationRemindersProvider);
                                    },
                                    onTaken: (rem) async {
                                      await ref
                                          .read(repositoryProvider)
                                          .markMedicationDoseTaken(rem.id);
                                      ref.invalidate(
                                          medicationRemindersProvider);
                                      if (context.mounted) {
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            behavior: SnackBarBehavior.floating,
                                            content: Text(
                                              isAr
                                                  ? 'تم تسجيل تناول الجرعة ✓ (${rem.drugName.pick(locale)})'
                                                  : 'Dose logged ✓ (${rem.drugName.pick(locale)})',
                                            ),
                                          ),
                                        );
                                      }
                                    },
                                    onTestAlarm: (rem) async {
                                      await MedicationReminderService.instance
                                          .scheduleTestReminderIn5Seconds(
                                        rem,
                                        isAr: isAr,
                                      );
                                      if (context.mounted) {
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            behavior: SnackBarBehavior.floating,
                                            content: Text(
                                              isAr
                                                  ? 'سيصلك إشعار تذكير تجريبي خلال 5 ثوانٍ 🔔'
                                                  : 'Test dose notification scheduled in 5 seconds 🔔',
                                            ),
                                          ),
                                        );
                                      }
                                    },
                                  ),
                                  const SizedBox(height: 14),
                                ],
                              );
                            },
                            loading: () => const SizedBox.shrink(),
                            error: (_, __) => const SizedBox.shrink(),
                          ),
                          const SizedBox(height: 2),
                          AsyncValueView<List<PrescriptionModel>>(
                            value: rxAsync,
                            isAr: isAr,
                            onRetry: () =>
                                ref.invalidate(prescriptionsProvider),
                            builder: (context, list) {
                              final pendingRenewalIds = renewalsAsync.value
                                      ?.where((r) =>
                                          r.status == RenewalStatus.pending)
                                      .map((r) => r.prescriptionId)
                                      .toSet() ??
                                  {};
                              final filtered = switch (_filter) {
                                _Filter.all => list,
                                _Filter.awaitingPharmacy => list
                                    .where((p) =>
                                        p.status == RxStatus.signed ||
                                        p.status == RxStatus.verified)
                                    .toList(),
                                _Filter.dispensed => list
                                    .where(
                                        (p) => p.status == RxStatus.dispensed)
                                    .toList(),
                                _Filter.rejected => list
                                    .where((p) => p.status == RxStatus.rejected)
                                    .toList(),
                              };
                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  SingleChildScrollView(
                                    scrollDirection: Axis.horizontal,
                                    child: Row(
                                      children: [
                                        _Chip(
                                          label:
                                              '${isAr ? "الكل" : "All"} (${list.length})',
                                          selected: _filter == _Filter.all,
                                          onTap: () => setState(
                                              () => _filter = _Filter.all),
                                          cs: cs,
                                        ),
                                        const SizedBox(width: 8),
                                        _Chip(
                                          label: l.activePrescriptions,
                                          selected: _filter ==
                                              _Filter.awaitingPharmacy,
                                          onTap: () => setState(() => _filter =
                                              _Filter.awaitingPharmacy),
                                          cs: cs,
                                        ),
                                        const SizedBox(width: 8),
                                        _Chip(
                                          label: l.dispensed,
                                          selected:
                                              _filter == _Filter.dispensed,
                                          onTap: () => setState(() =>
                                              _filter = _Filter.dispensed),
                                          cs: cs,
                                        ),
                                        const SizedBox(width: 8),
                                        _Chip(
                                          label: isAr ? 'مرفوضة' : 'Rejected',
                                          selected: _filter == _Filter.rejected,
                                          onTap: () => setState(
                                              () => _filter = _Filter.rejected),
                                          cs: cs,
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  if (filtered.isEmpty)
                                    EmptyState(
                                        icon: Icons.medication_outlined,
                                        message: l.prescriptionsEmpty)
                                  else
                                    for (final p in filtered) ...[
                                      _PrescriptionCard(
                                        l: l,
                                        cs: cs,
                                        isAr: isAr,
                                        locale: locale,
                                        rx: p,
                                        insuranceActive: profileAsync
                                                .value?.insuranceActive ??
                                            false,
                                        renewalPending:
                                            pendingRenewalIds.contains(p.id),
                                      ),
                                      const SizedBox(height: 14),
                                    ],
                                ],
                              );
                            },
                          ),
                          AsyncValueView<PatientProfile>(
                            value: profileAsync,
                            isAr: isAr,
                            loadingHeight: 0,
                            builder: (context, patient) =>
                                patient.chronicConditions.isEmpty
                                    ? const SizedBox.shrink()
                                    : _ChronicConditionsCard(
                                        cs: cs,
                                        isAr: isAr,
                                        locale: locale,
                                        conditions: patient.chronicConditions),
                          ),
                          SizedBox(
                              height:
                                  LiquidGlassMetrics.navBarClearance(context)),
                        ],
                      ),
                    ),
                  ]),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final ColorScheme cs;
  const _Chip(
      {required this.label,
      required this.selected,
      required this.onTap,
      required this.cs});

  @override
  Widget build(BuildContext context) {
    return LiquidGlassChip(
      label: label,
      selected: selected,
      onTap: onTap,
    );
  }
}

class _SafetyCheckBanner extends StatelessWidget {
  final AppLocalizations l;
  final ColorScheme cs;
  final bool isAr;
  final List<Bilingual> allergies;
  final Locale locale;
  const _SafetyCheckBanner(
      {required this.l,
      required this.cs,
      required this.isAr,
      required this.allergies,
      required this.locale});

  @override
  Widget build(BuildContext context) {
    final hasAllergies = allergies.isNotEmpty;
    final names = allergies.map((a) => a.pick(locale)).join('، ');
    return LiquidGlassCard(
      borderRadius: 16,
      tintColor: cs.tertiaryContainer.withValues(alpha: 0.25),
      borderColor: cs.tertiary,
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 36,
            height: 36,
            decoration:
                BoxDecoration(color: cs.tertiary, shape: BoxShape.circle),
            child: Icon(Icons.verified_user_rounded,
                size: 18, color: cs.onTertiary),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Flexible(
                      child: Text(l.safetyCheck,
                          style: AppTypography.labelLg
                              .copyWith(color: cs.tertiary)),
                    ),
                    const SizedBox(width: 8),
                    StatusBadge(
                        label: l.safe100,
                        backgroundColor: cs.tertiary,
                        textColor: cs.onTertiary,
                        fontSize: 10),
                  ],
                ),
                const SizedBox(height: 6),
                Text(l.safetyCheckBody(hasAllergies, names),
                    style: AppTypography.bodySm
                        .copyWith(color: cs.onSurfaceVariant),
                    textAlign: TextAlign.start),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PrescriptionCard extends ConsumerStatefulWidget {
  final AppLocalizations l;
  final ColorScheme cs;
  final bool isAr;
  final Locale locale;
  final PrescriptionModel rx;
  final bool insuranceActive;
  final bool renewalPending;
  const _PrescriptionCard({
    required this.l,
    required this.cs,
    required this.isAr,
    required this.locale,
    required this.rx,
    required this.insuranceActive,
    required this.renewalPending,
  });

  @override
  ConsumerState<_PrescriptionCard> createState() => _PrescriptionCardState();
}

class _PrescriptionCardState extends ConsumerState<_PrescriptionCard> {
  bool _expanded = true;
  bool _requesting = false;

  ({String label, Color bg, Color fg}) _statusStyle(ColorScheme cs, bool isAr) {
    switch (widget.rx.status) {
      case RxStatus.signed:
        return (
          label: isAr ? 'بانتظار التحقق' : 'Awaiting verification',
          bg: cs.surfaceContainerHigh,
          fg: cs.onSurfaceVariant
        );
      case RxStatus.verified:
        return (
          label: widget.l.validForDispensing,
          bg: cs.secondaryContainer.withOpacity(0.5),
          fg: cs.onSecondaryContainer
        );
      case RxStatus.dispensed:
        return (
          label: widget.l.dispensed,
          bg: cs.tertiaryContainer.withOpacity(0.5),
          fg: cs.onTertiaryContainer
        );
      case RxStatus.rejected:
        return (
          label: isAr ? 'مرفوضة' : 'Rejected',
          bg: cs.errorContainer,
          fg: cs.onErrorContainer
        );
      default:
        return (
          label: isAr ? 'مسودة' : 'Draft',
          bg: cs.surfaceContainerHigh,
          fg: cs.onSurfaceVariant
        );
    }
  }

  Future<void> _requestRenewal() async {
    final l = widget.l;
    final isAr = widget.isAr;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => LiquidGlassDialog(
        title: Text(l.requestRenewalConfirmTitle),
        content: Text(l.requestRenewalConfirmBody),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l.cancel)),
          LiquidGlassButton(
            label: l.send,
            fullWidth: false,
            height: 42,
            onPressed: () => Navigator.pop(ctx, true),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    setState(() => _requesting = true);
    try {
      await ref.read(repositoryProvider).requestRenewal(widget.rx.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(l.renewalRequestSent)));
      ref.invalidate(renewalsProvider);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(friendlyError(e, isAr: isAr))));
    } finally {
      if (mounted) setState(() => _requesting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = widget.cs;
    final isAr = widget.isAr;
    final rx = widget.rx;
    final df = DateFormat.yMMMd(isAr ? 'ar' : 'en');
    final status = _statusStyle(cs, isAr);

    return LiquidGlassCard(
      borderRadius: 18,
      child: Stack(
        children: [
          PositionedDirectional(
            end: -14,
            bottom: -14,
            child: Icon(Icons.local_hospital_rounded,
                size: 64, color: cs.primary.withOpacity(0.05)),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(children: [
                      Icon(Icons.receipt_long_rounded,
                          size: 17, color: cs.secondary),
                      const SizedBox(width: 6),
                      Directionality(
                        textDirection: TextDirection.ltr,
                        child: Text('#${rx.code}',
                            style: AppTypography.headlineSm
                                .copyWith(color: cs.primary)),
                      ),
                    ]),
                    StatusBadge(
                      label: status.label,
                      backgroundColor: status.bg,
                      textColor: status.fg,
                      fontSize: 10,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(rx.diagnosis.pick(widget.locale),
                    style: AppTypography.bodyMd.copyWith(
                      color: cs.onSurface,
                      fontWeight: FontWeight.w600,
                    ),
                    textAlign: TextAlign.start),
                if (rx.physicianName != null &&
                    (rx.physicianName!.ar.isNotEmpty ||
                        rx.physicianName!.en.isNotEmpty)) ...[
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.start,
                    children: [
                      Icon(Icons.medical_services_rounded,
                          size: 13, color: cs.secondary),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          rx.physicianSpeciality != null &&
                                  (rx.physicianSpeciality!.ar.isNotEmpty ||
                                      rx.physicianSpeciality!.en.isNotEmpty)
                              ? '${rx.physicianName!.pick(widget.locale)} • ${rx.physicianSpeciality!.pick(widget.locale)}'
                              : rx.physicianName!.pick(widget.locale),
                          style: AppTypography.labelSm
                              .copyWith(color: cs.secondary),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ],
                if (rx.pharmacy != null || rx.canChangePharmacy) ...[
                  const SizedBox(height: 8),
                  _PharmacyRow(rx: rx, isAr: isAr),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                            color: cs.surfaceContainer,
                            borderRadius: BorderRadius.circular(12)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(isAr ? 'تاريخ التحرير' : 'Issue date',
                                style: AppTypography.labelSm
                                    .copyWith(color: cs.onSurfaceVariant)),
                            const SizedBox(height: 2),
                            Text(df.format(rx.createdAt),
                                style: AppTypography.labelLg
                                    .copyWith(color: cs.primary)),
                            if (rx.dispensedAt != null)
                              Text(
                                  '${isAr ? "صُرفت" : "Dispensed"}: ${df.format(rx.dispensedAt!)}',
                                  style: AppTypography.labelSm
                                      .copyWith(color: cs.tertiary)),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                            color: cs.surfaceContainer,
                            borderRadius: BorderRadius.circular(12)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(isAr ? 'التأمين الصحي' : 'Health insurance',
                                style: AppTypography.labelSm
                                    .copyWith(color: cs.onSurfaceVariant)),
                            const SizedBox(height: 2),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.start,
                              children: [
                                Icon(Icons.health_and_safety_rounded,
                                    size: 14,
                                    color: widget.insuranceActive
                                        ? cs.tertiary
                                        : cs.error),
                                const SizedBox(width: 4),
                                Text(
                                  widget.insuranceActive
                                      ? (isAr ? 'ساري' : 'Active')
                                      : (isAr ? 'غير ساري' : 'Inactive'),
                                  style: AppTypography.labelLg.copyWith(
                                      color: widget.insuranceActive
                                          ? cs.tertiary
                                          : cs.error),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                        isAr
                            ? 'الأدوية (${rx.items.length})'
                            : 'Medications (${rx.items.length})',
                        style: AppTypography.labelLg
                            .copyWith(color: cs.onSurface)),
                    InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => setState(() => _expanded = !_expanded),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 6, vertical: 2),
                        child: Row(children: [
                          Text(
                              _expanded
                                  ? (isAr ? 'إخفاء' : 'Hide')
                                  : (isAr ? 'عرض' : 'Show'),
                              style: AppTypography.labelMd
                                  .copyWith(color: cs.secondary)),
                          const SizedBox(width: 2),
                          Icon(
                              _expanded
                                  ? Icons.keyboard_arrow_up_rounded
                                  : Icons.keyboard_arrow_down_rounded,
                              color: cs.secondary,
                              size: 18),
                        ]),
                      ),
                    ),
                  ],
                ),
                AnimatedSize(
                  duration: const Duration(milliseconds: 240),
                  curve: Curves.easeOutCubic,
                  child: !_expanded
                      ? const SizedBox.shrink()
                      : Column(
                          children: [
                            const SizedBox(height: 8),
                            for (final med in rx.items)
                              Container(
                                margin: const EdgeInsets.only(bottom: 8),
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color:
                                      cs.secondaryContainer.withOpacity(0.22),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.center,
                                  children: [
                                    Container(
                                      width: 40,
                                      height: 40,
                                      decoration: BoxDecoration(
                                        color: cs.secondary.withOpacity(0.15),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Icon(Icons.medication_rounded,
                                          size: 20, color: cs.secondary),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${med.name.pick(widget.locale)} ${med.dose}',
                                            style: AppTypography.headlineSm
                                                .copyWith(color: cs.onSurface),
                                          ),
                                          Text(
                                            med.frequency.pick(widget.locale),
                                            style: AppTypography.bodySm
                                                .copyWith(
                                                    color: cs.onSurfaceVariant),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    StatusBadge(
                                      label: '×${med.quantity}',
                                      backgroundColor: cs.surfaceContainerLowest
                                          .withOpacity(0.9),
                                      textColor: cs.secondary,
                                      fontSize: 10,
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          final meds = rx.items
                              .map((m) =>
                                  '${m.name.pick(widget.locale)} ${m.dose}')
                              .join('، ');
                          Share.share(
                            '${isAr ? "روشتة" : "Prescription"} #${rx.code}\n'
                            '${rx.diagnosis.pick(widget.locale)}\n$meds',
                          );
                        },
                        icon: Icon(Icons.share_rounded,
                            size: 16, color: cs.secondary),
                        label: Text(isAr ? 'مشاركة' : 'Share',
                            style: AppTypography.labelLg
                                .copyWith(color: cs.secondary)),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 44),
                          side: BorderSide(color: cs.secondary),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10)),
                        ),
                      ),
                    ),
                    if (rx.canRequestRenewal) ...[
                      const SizedBox(width: 10),
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: (widget.renewalPending || _requesting)
                              ? null
                              : _requestRenewal,
                          icon: _requesting
                              ? SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                      strokeWidth: 2, color: cs.onPrimary))
                              : Icon(Icons.refresh_rounded,
                                  size: 16, color: cs.onPrimary),
                          label: Text(
                            widget.renewalPending
                                ? widget.l.renewalPendingBadge
                                : widget.l.requestRenewal,
                            style: AppTypography.labelLg
                                .copyWith(color: cs.onPrimary),
                            overflow: TextOverflow.ellipsis,
                          ),
                          style: ElevatedButton.styleFrom(
                            minimumSize: const Size(0, 44),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10)),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Shows where the prescription will be dispensed and lets the citizen pick another pharmacy
/// until it is dispensed (only the chosen pharmacy can dispense it).
class _PharmacyRow extends ConsumerStatefulWidget {
  final PrescriptionModel rx;
  final bool isAr;
  const _PharmacyRow({required this.rx, required this.isAr});

  @override
  ConsumerState<_PharmacyRow> createState() => _PharmacyRowState();
}

class _PharmacyRowState extends ConsumerState<_PharmacyRow> {
  bool _busy = false;

  Future<void> _change() async {
    final isAr = widget.isAr;
    final chosen = await showModalBottomSheet<FacilityModel>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _PharmacyPickerSheet(isAr: isAr, currentId: widget.rx.pharmacy?.id),
    );
    if (chosen == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(repositoryProvider).changePrescriptionPharmacy(widget.rx.id, chosen.id);
      ref.invalidate(prescriptionsProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(isAr
                ? 'تم نقل الروشتة إلى ${chosen.name.ar}'
                : 'Prescription moved to ${chosen.name.en}')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(friendlyError(e, isAr: isAr))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isAr = widget.isAr;
    final p = widget.rx.pharmacy;
    return Row(
      children: [
        Icon(Icons.local_pharmacy_rounded, size: 14, color: cs.tertiary),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            p == null
                ? (isAr ? 'أي صيدلية' : 'Any pharmacy')
                : '${isAr ? p.name.ar : p.name.en}${p.city != null ? ' — ${p.city}' : ''}',
            style: AppTypography.labelSm.copyWith(color: cs.onSurfaceVariant),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (widget.rx.canChangePharmacy)
          TextButton(
            onPressed: _busy ? null : _change,
            child: _busy
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(isAr ? 'تغيير الصيدلية' : 'Change'),
          ),
      ],
    );
  }
}

class _PharmacyPickerSheet extends ConsumerStatefulWidget {
  final bool isAr;
  final String? currentId;
  const _PharmacyPickerSheet({required this.isAr, this.currentId});

  @override
  ConsumerState<_PharmacyPickerSheet> createState() => _PharmacyPickerSheetState();
}

class _PharmacyPickerSheetState extends ConsumerState<_PharmacyPickerSheet> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isAr = widget.isAr;
    final async = ref.watch(pharmaciesProvider);
    return Directionality(
      textDirection: isAr ? TextDirection.rtl : TextDirection.ltr,
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.75,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(isAr ? 'اختر الصيدلية' : 'Choose a pharmacy',
                  style: AppTypography.bodyMd.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              TextField(
                decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search_rounded),
                  hintText: isAr ? 'ابحث بالاسم أو المدينة' : 'Search by name or city',
                ),
                onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: async.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => Center(child: Text(friendlyError(e, isAr: isAr))),
                  data: (list) {
                    final shown = list
                        .where((f) =>
                            _q.isEmpty ||
                            f.name.ar.toLowerCase().contains(_q) ||
                            f.name.en.toLowerCase().contains(_q) ||
                            (f.city ?? '').toLowerCase().contains(_q))
                        .toList();
                    if (shown.isEmpty) {
                      return Center(child: Text(isAr ? 'لا توجد صيدليات' : 'No pharmacies'));
                    }
                    return ListView.separated(
                      itemCount: shown.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (context, i) {
                        final f = shown[i];
                        final current = f.id == widget.currentId;
                        return ListTile(
                          leading: Icon(Icons.local_pharmacy_rounded, color: cs.tertiary),
                          title: Text(isAr ? f.name.ar : f.name.en),
                          subtitle: f.place(isAr).isEmpty ? null : Text(f.place(isAr)),
                          trailing: current ? Icon(Icons.check_circle_rounded, color: cs.primary) : null,
                          onTap: current ? null : () => Navigator.pop(context, f),
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ChronicConditionsCard extends StatelessWidget {
  final ColorScheme cs;
  final bool isAr;
  final Locale locale;
  final List<Bilingual> conditions;
  const _ChronicConditionsCard(
      {required this.cs,
      required this.isAr,
      required this.locale,
      required this.conditions});

  @override
  Widget build(BuildContext context) {
    return LiquidGlassCard(
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(16),
      borderRadius: 18,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                  isAr
                      ? 'الأمراض المزمنة المسجلة'
                      : 'Registered chronic conditions',
                  style: AppTypography.headlineSm.copyWith(color: cs.primary)),
              StatusBadge(
                  label: isAr ? 'مزمن' : 'Chronic',
                  backgroundColor: cs.surfaceContainerHigh,
                  textColor: cs.onSurfaceVariant,
                  fontSize: 10),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.start,
            children: conditions
                .map((c) => Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                          color: cs.surfaceContainerLow,
                          borderRadius: BorderRadius.circular(20)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(Icons.favorite_rounded,
                            size: 14, color: cs.secondary),
                        const SizedBox(width: 6),
                        Text(c.pick(locale),
                            style: AppTypography.bodySm
                                .copyWith(color: cs.onSurface)),
                      ]),
                    ))
                .toList(),
          ),
        ],
      ),
    );
  }
}

class _MedicationRemindersPanel extends StatelessWidget {
  final List<MedicationReminderModel> reminders;
  final bool isAr;
  final Future<void> Function(MedicationReminderModel rem, bool active)
      onToggle;
  final Future<void> Function(MedicationReminderModel rem) onTaken;
  final Future<void> Function(MedicationReminderModel rem) onTestAlarm;

  const _MedicationRemindersPanel({
    required this.reminders,
    required this.isAr,
    required this.onToggle,
    required this.onTaken,
    required this.onTestAlarm,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final loc = Locale(isAr ? 'ar' : 'en');
    final activeCount = reminders.where((r) => r.isActive).length;

    return LiquidGlassCard(
      padding: const EdgeInsets.all(14),
      borderRadius: 18,
      tintColor: cs.secondaryContainer.withValues(alpha: 0.28),
      borderColor: cs.secondary,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.alarm_on_rounded, color: cs.secondary, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isAr
                          ? 'تذكيرات مواعيد الأدوية المصروفة'
                          : 'Dispensed Medication Dose Reminders',
                      style:
                          AppTypography.headlineSm.copyWith(color: cs.primary),
                    ),
                    Text(
                      isAr
                          ? 'تُفعَّل تلقائياً عند صرف الصيدلي للروشتة ($activeCount نشط)'
                          : 'Auto-scheduled when pharmacy dispenses your Rx ($activeCount active)',
                      style: AppTypography.labelSm
                          .copyWith(color: cs.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          for (final rem in reminders)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: cs.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: cs.outlineVariant.withOpacity(0.45)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              rem.drugName.pick(loc),
                              style: AppTypography.labelLg
                                  .copyWith(color: cs.onSurface),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${rem.dose} • ${rem.frequency.pick(loc)} • ${isAr ? "متبقي ${rem.daysRemaining} يوم" : "${rem.daysRemaining}d left"}',
                              style: AppTypography.labelSm
                                  .copyWith(color: cs.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                      Switch.adaptive(
                        value: rem.isActive,
                        onChanged: (val) => onToggle(rem, val),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final t in rem.scheduleTimes)
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: cs.primaryContainer.withOpacity(0.5),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            '⏰ $t',
                            style: AppTypography.labelSm
                                .copyWith(color: cs.primary),
                          ),
                        ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: cs.surfaceContainerLow,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          isAr
                              ? 'الجرعات المسجلة: ${rem.dosesTakenCount}'
                              : 'Logged: ${rem.dosesTakenCount}',
                          style: AppTypography.labelSm,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.tonalIcon(
                          onPressed: () => onTaken(rem),
                          icon: const Icon(Icons.check_circle_outline_rounded,
                              size: 16),
                          label: Text(
                            isAr ? 'أخذت الجرعة ✓' : 'Mark Taken',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: () => onTestAlarm(rem),
                        icon: const Icon(Icons.notifications_active_outlined,
                            size: 16),
                        label: Text(
                          isAr ? 'تجربة تنبيه (5 ث)' : 'Test 5s',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
