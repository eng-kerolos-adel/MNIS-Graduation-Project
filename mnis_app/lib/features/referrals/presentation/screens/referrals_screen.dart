import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart' hide TextDirection;

import '../../../../core/models/models.dart';
import '../../../../core/providers/data_providers.dart';
import '../../../../core/providers/session_provider.dart';
import '../../../../core/theme/app_typography.dart';
import '../../../../core/utils/error_messages.dart';
import '../../../../core/utils/providers.dart';
import '../../../../core/utils/shared_widgets.dart';
import '../../../../core/widgets/async_view.dart';
import '../../../../core/widgets/liquid_glass.dart';
import '../../../../core/widgets/responsive_center.dart';

/// The citizen's referrals: where they were sent, the status, the result returned, and
/// their consent to share the file — which they can withdraw before it is carried out.
class ReferralsScreen extends ConsumerWidget {
  const ReferralsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cs = Theme.of(context).colorScheme;
    final isAr = ref.watch(localeProvider).languageCode == 'ar';
    final async = ref.watch(referralsProvider);

    return Scaffold(
      backgroundColor: cs.surface,
      appBar: AppBar(
        centerTitle: true,
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        flexibleSpace: const LiquidGlassAppBarBackground(),
        title: Text(isAr ? 'تحويلاتي الطبية' : 'My referrals'),
        leading: IconButton(
          icon: Icon(isAr ? Icons.arrow_forward_rounded : Icons.arrow_back_rounded),
          onPressed: () => context.pop(),
        ),
      ),
      body: LiquidGlassAmbientBackdrop(
        child: Directionality(
          textDirection: isAr ? TextDirection.rtl : TextDirection.ltr,
          child: RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(referralsProvider);
              await ref.read(referralsProvider.future).catchError((_) => <ReferralModel>[]);
            },
            child: AsyncValueView<List<ReferralModel>>(
              value: async,
              isAr: isAr,
              onRetry: () => ref.invalidate(referralsProvider),
              builder: (context, items) {
                if (items.isEmpty) {
                  return ResponsiveCenter(
                    child: ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        const SizedBox(height: 40),
                        EmptyState(
                          icon: Icons.alt_route_rounded,
                          message: isAr
                              ? 'لا توجد تحويلات طبية حتى الآن'
                              : 'You have no referrals yet',
                        ),
                      ],
                    ),
                  );
                }
                return ResponsiveCenter(
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
                    itemCount: items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 12),
                    itemBuilder: (context, i) => _ReferralCard(r: items[i], isAr: isAr),
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

({String label, Color bg, Color fg}) _statusStyle(ReferralStatus s, bool isAr, ColorScheme cs) =>
    switch (s) {
      ReferralStatus.pending => (
          label: isAr ? 'بانتظار المنشأة' : 'Waiting for facility',
          bg: cs.surfaceContainerHigh,
          fg: cs.onSurfaceVariant,
        ),
      ReferralStatus.accepted => (
          label: isAr ? 'مقبول — توجّه للمنشأة' : 'Accepted — go to facility',
          bg: cs.secondaryContainer.withValues(alpha: 0.6),
          fg: cs.onSecondaryContainer,
        ),
      ReferralStatus.inProgress => (
          label: isAr ? 'جاري التنفيذ' : 'In progress',
          bg: cs.primaryContainer.withValues(alpha: 0.6),
          fg: cs.onPrimaryContainer,
        ),
      ReferralStatus.completed => (
          label: isAr ? 'مكتمل' : 'Completed',
          bg: cs.tertiaryContainer.withValues(alpha: 0.6),
          fg: cs.onTertiaryContainer,
        ),
      ReferralStatus.rejected => (
          label: isAr ? 'مرفوض' : 'Declined',
          bg: cs.errorContainer,
          fg: cs.onErrorContainer,
        ),
      ReferralStatus.cancelled => (
          label: isAr ? 'ملغي' : 'Cancelled',
          bg: cs.surfaceContainerHigh,
          fg: cs.onSurfaceVariant,
        ),
    };

class _ReferralCard extends ConsumerStatefulWidget {
  final ReferralModel r;
  final bool isAr;
  const _ReferralCard({required this.r, required this.isAr});

  @override
  ConsumerState<_ReferralCard> createState() => _ReferralCardState();
}

class _ReferralCardState extends ConsumerState<_ReferralCard> {
  bool _busy = false;

  Future<void> _withdraw() async {
    final isAr = widget.isAr;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isAr ? 'سحب الموافقة؟' : 'Withdraw consent?'),
        content: Text(isAr
            ? 'لن تتمكن المنشأة من الاطلاع على ملفك، وسيتم إلغاء هذا التحويل وإبلاغ طبيبك.'
            : 'The facility will no longer see your file, this referral will be cancelled and your doctor told.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(isAr ? 'تراجع' : 'Keep')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(isAr ? 'سحب الموافقة' : 'Withdraw')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(repositoryProvider).withdrawReferralConsent(widget.r.id);
      ref.invalidate(referralsProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(isAr
                ? 'تم سحب موافقتك وإلغاء التحويل'
                : 'Consent withdrawn; referral cancelled')));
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
    final r = widget.r;
    final isAr = widget.isAr;
    final cs = Theme.of(context).colorScheme;
    final df = DateFormat.yMMMd(isAr ? 'ar' : 'en');
    final st = _statusStyle(r.status, isAr, cs);
    final place = r.facility != null
        ? '${isAr ? r.facility!.name.ar : r.facility!.name.en}'
            '${r.department != null ? ' — ${isAr ? r.department!.ar : r.department!.en}' : ''}'
        : (r.department != null ? (isAr ? r.department!.ar : r.department!.en) : r.target);
    final address = r.facility?.place(isAr) ?? '';
    final label = AppTypography.labelSm.copyWith(color: cs.onSurfaceVariant);

    return LiquidGlassCard(
      borderRadius: 18,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                switch (r.target) {
                  'LAB' => Icons.biotech_rounded,
                  'PHARMACY' => Icons.local_pharmacy_rounded,
                  _ => Icons.local_hospital_rounded,
                },
                color: cs.secondary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(place,
                    style: AppTypography.bodyMd
                        .copyWith(color: cs.onSurface, fontWeight: FontWeight.w700)),
              ),
              if (r.urgency == 'CRITICAL')
                StatusBadge(
                  label: isAr ? 'طارئ' : 'Urgent',
                  backgroundColor: cs.errorContainer,
                  textColor: cs.onErrorContainer,
                  fontSize: 10,
                ),
            ],
          ),
          if (address.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(address, style: label),
          ],
          if (r.facility?.phone != null) ...[
            const SizedBox(height: 2),
            Text(r.facility!.phone!, style: label, textDirection: TextDirection.ltr),
          ],
          const SizedBox(height: 8),
          Text(isAr ? r.reason.ar : r.reason.en,
              style: AppTypography.bodyMd.copyWith(color: cs.onSurface)),
          if (r.testPanel != null) Text('${isAr ? 'التحليل' : 'Test'}: ${r.testPanel}', style: label),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              StatusBadge(label: st.label, backgroundColor: st.bg, textColor: st.fg, fontSize: 10),
              Text(
                '${isAr ? 'من' : 'From'} ${r.doctorName != null ? (isAr ? r.doctorName!.ar : r.doctorName!.en) : '—'} • ${df.format(r.createdAt)}',
                style: label,
              ),
            ],
          ),
          if (r.result != null) ...[
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: cs.tertiaryContainer.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(isAr ? 'النتيجة' : 'Result', style: label),
                  const SizedBox(height: 2),
                  Text(isAr ? r.result!.ar : r.result!.en,
                      style: AppTypography.bodyMd.copyWith(color: cs.onSurface)),
                ],
              ),
            ),
          ] else if (r.responseNote != null && r.status == ReferralStatus.rejected) ...[
            const SizedBox(height: 8),
            Text(isAr ? r.responseNote!.ar : r.responseNote!.en, style: label),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(
                r.consentRevokedAt != null
                    ? Icons.privacy_tip_outlined
                    : Icons.verified_user_outlined,
                size: 16,
                color: r.consentRevokedAt != null ? cs.error : cs.secondary,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  r.consentRevokedAt != null
                      ? (isAr ? 'سحبت موافقتك على مشاركة ملفك' : 'You withdrew consent to share your file')
                      : r.consentAt != null
                          ? (isAr
                              ? 'وافقت على أن ترى هذه المنشأة ملفك أثناء التحويل فقط'
                              : 'You agreed this facility may see your file during this referral only')
                          : (isAr ? 'لا توجد موافقة مسجلة' : 'No consent on record'),
                  style: label,
                ),
              ),
            ],
          ),
          if (r.canWithdrawConsent) ...[
            const SizedBox(height: 8),
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton.icon(
                onPressed: _busy ? null : _withdraw,
                icon: _busy
                    ? const SizedBox(
                        width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.block_rounded, size: 18),
                label: Text(isAr ? 'سحب الموافقة وإلغاء التحويل' : 'Withdraw consent & cancel'),
                style: TextButton.styleFrom(foregroundColor: cs.error),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
