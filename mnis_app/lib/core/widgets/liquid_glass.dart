import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_colors.dart';
import '../theme/app_typography.dart';

/// Shared geometry metrics for screens sitting above the floating Liquid Glass dock.
abstract class LiquidGlassMetrics {
  static double navBarClearance(BuildContext context) =>
      MediaQuery.paddingOf(context).bottom + 102;
}

/// Stationary Apple Liquid Glass optical surface with hardware backdrop blur
/// (`ImageFilter.blur`, `TileMode.clamp`), diagonal frosted wash, convex
/// liquid meniscus, caustic internal bounce, subtle inner prism bevel, and
/// dual-arc pure-white Fresnel specular rims.
///
/// Reserved for floating chrome (bottom navigation dock, modal bottom sheets,
/// dialogs, floating action buttons, splash/lock hero orbs) so scrolling lists
/// remain locked at 120fps without nested backdrop compositing passes.
class LiquidGlassSurface extends StatelessWidget {
  final Widget child;
  final double borderRadius;
  final double blurSigma;
  final Offset lightOffset;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Color? tintColor;
  final Color? causticAccent;
  final double lightOpacity;
  final double darkOpacity;
  final bool showShadow;

  const LiquidGlassSurface({
    super.key,
    required this.child,
    this.borderRadius = 24.0,
    this.blurSigma = 22.0,
    this.lightOffset = const Offset(-0.65, -0.76),
    this.padding,
    this.margin,
    this.tintColor,
    this.causticAccent,
    this.lightOpacity = 0.28,
    this.darkOpacity = 0.34,
    this.showShadow = true,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(borderRadius);
    final baseTint = tintColor ??
        (isDark ? AppColors.surfaceContainerLowDark : Colors.white);
    final fillOpacity = isDark ? darkOpacity : lightOpacity;
    final sigma = blurSigma.clamp(0.0, 28.0);

    Widget glass = RepaintBoundary(
      child: ClipRRect(
        borderRadius: radius,
        child: BackdropFilter(
          filter: ui.ImageFilter.blur(
            sigmaX: sigma,
            sigmaY: sigma,
            tileMode: ui.TileMode.clamp,
          ),
          child: CustomPaint(
            foregroundPainter: _AppleLiquidVolumePainter(
              borderRadius: borderRadius,
              isDark: isDark,
              lightOffset: lightOffset,
              paintInternalVolume: true,
              rimWidth: 1.3,
              causticAccent: causticAccent ?? AppColors.secondary,
              meniscusStrength: 1.18,
            ),
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: radius,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    baseTint.withValues(
                      alpha: (fillOpacity + 0.16).clamp(0.0, 0.92),
                    ),
                    baseTint.withValues(
                      alpha: (fillOpacity * 0.72).clamp(0.0, 0.90),
                    ),
                  ],
                ),
              ),
              child: padding != null
                  ? Padding(padding: padding!, child: child)
                  : child,
            ),
          ),
        ),
      ),
    );

    if (showShadow || margin != null) {
      glass = Container(
        margin: margin,
        decoration: showShadow
            ? BoxDecoration(
                borderRadius: radius,
                boxShadow: [
                  BoxShadow(
                    color: AppColors.primary.withValues(
                      alpha: isDark ? 0.40 : 0.14,
                    ),
                    blurRadius: 26,
                    offset: const Offset(0, 10),
                  ),
                  BoxShadow(
                    color: AppColors.secondary.withValues(
                      alpha: isDark ? 0.14 : 0.06,
                    ),
                    blurRadius: 10,
                    offset: const Offset(0, 3),
                  ),
                ],
              )
            : null,
        child: glass,
      );
    }

    return glass;
  }
}

/// 120fps translucent Liquid Glass card crafted for scrollable lists, grids,
/// and form panels over [LiquidGlassAmbientBackdrop] without expensive
/// per-tile `BackdropFilter` compositing churn.
class LiquidGlassCard extends StatefulWidget {
  final Widget child;
  final double borderRadius;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Color? tintColor;
  final Color? borderColor;
  final VoidCallback? onTap;
  final bool elevated;

  const LiquidGlassCard({
    super.key,
    required this.child,
    this.borderRadius = 20.0,
    this.padding,
    this.margin,
    this.tintColor,
    this.borderColor,
    this.onTap,
    this.elevated = false,
  });

  @override
  State<LiquidGlassCard> createState() => _LiquidGlassCardState();
}

class _LiquidGlassCardState extends State<LiquidGlassCard> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(widget.borderRadius);

    final Color upperTint;
    final Color lowerTint;
    if (widget.tintColor != null) {
      upperTint = widget.tintColor!.withValues(
        alpha: isDark
            ? (widget.elevated ? 0.46 : 0.40)
            : (widget.elevated ? 0.50 : 0.44),
      );
      lowerTint = widget.tintColor!.withValues(
        alpha: isDark
            ? (widget.elevated ? 0.24 : 0.20)
            : (widget.elevated ? 0.26 : 0.22),
      );
    } else if (isDark) {
      upperTint = AppColors.surfaceContainerLowDark.withValues(
        alpha: widget.elevated ? 0.48 : 0.40,
      );
      lowerTint = AppColors.surfaceDark.withValues(
        alpha: widget.elevated ? 0.24 : 0.18,
      );
    } else {
      upperTint = Colors.white.withValues(alpha: widget.elevated ? 0.52 : 0.44);
      lowerTint = Colors.white.withValues(alpha: widget.elevated ? 0.22 : 0.16);
    }

    Widget cardBody = ClipRRect(
      borderRadius: radius,
      child: CustomPaint(
        foregroundPainter: _AppleLiquidVolumePainter(
          borderRadius: widget.borderRadius,
          isDark: isDark,
          lightOffset: const Offset(-0.65, -0.76),
          paintInternalVolume: true,
          rimWidth: 1.25,
          causticAccent: widget.borderColor ?? AppColors.secondary,
          meniscusStrength: widget.elevated ? 1.20 : 1.05,
        ),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: radius,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [upperTint, lowerTint],
            ),
          ),
          child: widget.onTap != null
              ? Material(
                  color: Colors.transparent,
                  child: InkWell(
                    borderRadius: radius,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      widget.onTap?.call();
                    },
                    onTapDown: (_) => setState(() => _pressed = true),
                    onTapUp: (_) => setState(() => _pressed = false),
                    onTapCancel: () => setState(() => _pressed = false),
                    child: widget.padding != null
                        ? Padding(padding: widget.padding!, child: widget.child)
                        : widget.child,
                  ),
                )
              : (widget.padding != null
                  ? Padding(padding: widget.padding!, child: widget.child)
                  : widget.child),
        ),
      ),
    );

    cardBody = Container(
      margin: widget.margin,
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withValues(
              alpha: isDark
                  ? (widget.elevated ? 0.34 : 0.22)
                  : (widget.elevated ? 0.12 : 0.08),
            ),
            blurRadius: widget.elevated ? 22 : 14,
            offset: Offset(0, widget.elevated ? 8 : 4),
          ),
          BoxShadow(
            color: AppColors.secondary.withValues(
              alpha: isDark ? 0.10 : 0.04,
            ),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: cardBody,
    );

    if (widget.onTap != null) {
      return AnimatedScale(
        scale: _pressed ? 0.985 : 1.0,
        duration: const Duration(milliseconds: 110),
        curve: Curves.easeOutCubic,
        child: cardBody,
      );
    }

    return cardBody;
  }
}

enum LiquidGlassButtonVariant { primary, secondary, destructive }

/// Tactile sculpted translucent Liquid Glass CTA button with glossy top
/// meniscus, bottom caustic bounce, subtle chromatic inner bevel, and
/// pointer-tracking pure-white specular catchlights at 120fps.
class LiquidGlassButton extends StatefulWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final LiquidGlassButtonVariant variant;
  final bool loading;
  final bool fullWidth;
  final double height;
  final double borderRadius;

  const LiquidGlassButton({
    super.key,
    required this.label,
    this.icon,
    this.onPressed,
    this.variant = LiquidGlassButtonVariant.primary,
    this.loading = false,
    this.fullWidth = true,
    this.height = 52.0,
    this.borderRadius = 18.0,
  });

  @override
  State<LiquidGlassButton> createState() => _LiquidGlassButtonState();
}

class _LiquidGlassButtonState extends State<LiquidGlassButton> {
  bool _pressed = false;
  Offset _lightOffset = const Offset(-0.65, -0.76);

  void _updatePointerLight(Offset localPos, double width) {
    if (width <= 0) return;
    final nx = ((localPos.dx / width) * 2.0 - 1.0).clamp(-0.95, 0.95);
    setState(() {
      _pressed = true;
      _lightOffset = Offset(nx, -0.78);
    });
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final enabled = widget.onPressed != null && !widget.loading;
    final radius = BorderRadius.circular(widget.borderRadius);

    final (
      Color topColor,
      Color bottomColor,
      Color fgColor,
      Color glowColor,
      Color causticColor
    ) = switch (widget.variant) {
      LiquidGlassButtonVariant.primary => (
          (Color.lerp(cs.primary, AppColors.secondary, 0.24) ?? cs.primary)
              .withValues(alpha: isDark ? 0.84 : 0.86),
          cs.primary.withValues(alpha: isDark ? 0.72 : 0.74),
          cs.onPrimary,
          cs.primary,
          AppColors.secondaryContainer,
        ),
      LiquidGlassButtonVariant.destructive => (
          (Color.lerp(cs.error, Colors.white, 0.10) ?? cs.error)
              .withValues(alpha: isDark ? 0.84 : 0.86),
          cs.error.withValues(alpha: isDark ? 0.72 : 0.74),
          cs.onError,
          cs.error,
          cs.errorContainer,
        ),
      LiquidGlassButtonVariant.secondary => (
          isDark
              ? Colors.white.withValues(alpha: 0.18)
              : Colors.white.withValues(alpha: 0.52),
          isDark
              ? AppColors.secondaryContainerDark.withValues(alpha: 0.22)
              : Colors.white.withValues(alpha: 0.22),
          isDark ? cs.secondary : cs.primary,
          cs.secondary,
          AppColors.secondary,
        ),
    };

    final isSecondary = widget.variant == LiquidGlassButtonVariant.secondary;

    return AnimatedScale(
      scale: (_pressed && enabled) ? 0.968 : 1.0,
      duration: const Duration(milliseconds: 110),
      curve: Curves.easeOutCubic,
      child: Opacity(
        opacity: enabled || widget.loading ? 1.0 : 0.52,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final width = constraints.hasBoundedWidth
                ? constraints.maxWidth
                : 240.0;
            return Container(
              width: widget.fullWidth ? double.infinity : null,
              height: widget.height,
              decoration: BoxDecoration(
                borderRadius: radius,
                boxShadow: enabled
                    ? [
                        BoxShadow(
                          color: glowColor.withValues(
                            alpha: isSecondary
                                ? (isDark ? 0.20 : 0.09)
                                : (isDark ? 0.32 : 0.22),
                          ),
                          blurRadius: _pressed ? 8 : 12,
                          offset: Offset(0, _pressed ? 3 : 5),
                        ),
                      ]
                    : null,
              ),
              child: ClipRRect(
                borderRadius: radius,
                child: CustomPaint(
                  foregroundPainter: _AppleLiquidVolumePainter(
                    borderRadius: widget.borderRadius,
                    isDark: isSecondary ? isDark : true,
                    lightOffset: _lightOffset,
                    paintInternalVolume: true,
                    rimWidth: 1.3,
                    causticAccent: causticColor,
                    meniscusStrength: isSecondary ? 1.05 : 1.30,
                  ),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      borderRadius: radius,
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [topColor, bottomColor],
                      ),
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: radius,
                        onTap: enabled
                            ? () {
                                HapticFeedback.lightImpact();
                                widget.onPressed?.call();
                              }
                            : null,
                        onTapDown: enabled
                            ? (d) =>
                                _updatePointerLight(d.localPosition, width)
                            : null,
                        onTapUp: (_) => setState(() => _pressed = false),
                        onTapCancel: () => setState(() => _pressed = false),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 18),
                          child: Center(
                            child: widget.loading
                                ? SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2.2,
                                      color: fgColor,
                                    ),
                                  )
                                : Row(
                                    mainAxisSize: MainAxisSize.min,
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      if (widget.icon != null) ...[
                                        Icon(widget.icon,
                                            size: 20, color: fgColor),
                                        const SizedBox(width: 8),
                                      ],
                                      Flexible(
                                        child: Text(
                                          widget.label,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: AppTypography.headlineSm
                                              .copyWith(
                                            color: fgColor,
                                            fontSize: 15,
                                          ),
                                        ),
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
            );
          },
        ),
      ),
    );
  }
}

/// Interactive translucent Liquid Glass filter capsule with glossy meniscus,
/// bottom caustic bounce, and dual pure-white specular arcs.
class LiquidGlassChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;
  final Color? accentColor;

  const LiquidGlassChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
    this.accentColor,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = accentColor ?? cs.primary;
    final fg = selected ? cs.onPrimary : cs.onSurface;
    final radius = BorderRadius.circular(999);

    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        onTap();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: [
            BoxShadow(
              color: (selected ? accent : AppColors.primary).withValues(
                alpha: selected ? (isDark ? 0.34 : 0.24) : 0.08,
              ),
              blurRadius: selected ? 14 : 8,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: radius,
          child: CustomPaint(
            foregroundPainter: _AppleLiquidVolumePainter(
              borderRadius: 999,
              isDark: selected ? true : isDark,
              lightOffset: const Offset(-0.65, -0.76),
              paintInternalVolume: true,
              rimWidth: 1.2,
              causticAccent:
                  selected ? AppColors.secondaryContainer : AppColors.secondary,
              meniscusStrength: 1.1,
            ),
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: radius,
                gradient: selected
                    ? LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          (Color.lerp(accent, AppColors.secondary, 0.26) ??
                                  accent)
                              .withValues(alpha: 0.90),
                          accent.withValues(alpha: 0.78),
                        ],
                      )
                    : LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: isDark
                            ? [
                                Colors.white.withValues(alpha: 0.16),
                                AppColors.surfaceContainerDark
                                    .withValues(alpha: 0.24),
                              ]
                            : [
                                Colors.white.withValues(alpha: 0.50),
                                Colors.white.withValues(alpha: 0.22),
                              ],
                      ),
              ),
              child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (icon != null) ...[
                      Icon(icon, size: 15, color: fg),
                      const SizedBox(width: 6),
                    ],
                    Text(
                      label,
                      style: AppTypography.labelMd.copyWith(
                        color: fg,
                        fontWeight:
                            selected ? FontWeight.w700 : FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Floating frosted Apple Liquid Glass extended FAB.
class LiquidGlassFab extends StatefulWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color? tintColor;

  const LiquidGlassFab({
    super.key,
    required this.icon,
    required this.label,
    this.onPressed,
    this.tintColor,
  });

  @override
  State<LiquidGlassFab> createState() => _LiquidGlassFabState();
}

class _LiquidGlassFabState extends State<LiquidGlassFab> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tint = widget.tintColor ?? cs.primary;
    final fg = cs.onPrimary;

    return AnimatedScale(
      scale: _pressed ? 0.94 : 1.0,
      duration: const Duration(milliseconds: 110),
      curve: Curves.easeOutCubic,
      child: GestureDetector(
        onTap: widget.onPressed == null
            ? null
            : () {
                HapticFeedback.lightImpact();
                widget.onPressed?.call();
              },
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) => setState(() => _pressed = false),
        onTapCancel: () => setState(() => _pressed = false),
        child: LiquidGlassSurface(
          borderRadius: 999,
          blurSigma: 18.0,
          tintColor: tint,
          causticAccent: AppColors.secondaryContainer,
          lightOpacity: 0.72,
          darkOpacity: 0.68,
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(widget.icon, size: 20, color: fg),
              const SizedBox(width: 8),
              Text(
                widget.label,
                style: AppTypography.headlineSm.copyWith(
                  color: fg,
                  fontSize: 14,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Sculpted floating Apple Liquid Glass Dialog.
class LiquidGlassDialog extends StatelessWidget {
  final Widget? icon;
  final Widget? title;
  final Widget? content;
  final List<Widget> actions;
  final double maxWidth;

  const LiquidGlassDialog({
    super.key,
    this.icon,
    this.title,
    this.content,
    this.actions = const [],
    this.maxWidth = 420.0,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return Dialog(
      backgroundColor: Colors.transparent,
      elevation: 0,
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: LiquidGlassSurface(
          borderRadius: 28,
          blurSigma: 24.0,
          lightOpacity: 0.46,
          darkOpacity: 0.50,
          padding: const EdgeInsets.fromLTRB(22, 22, 22, 18),
          child: Material(
            type: MaterialType.transparency,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (icon != null) ...[
                  Center(child: icon!),
                  const SizedBox(height: 12),
                ],
                if (title != null)
                  DefaultTextStyle(
                    style: AppTypography.headlineMd.copyWith(color: cs.onSurface),
                    child: title!,
                  ),
                if (title != null && content != null)
                  const SizedBox(height: 10),
                if (content != null)
                  Flexible(
                    child: SingleChildScrollView(
                      child: DefaultTextStyle(
                        style: AppTypography.bodyMd
                            .copyWith(color: cs.onSurfaceVariant),
                        child: content!,
                      ),
                    ),
                  ),
                if (actions.isNotEmpty) ...[
                  const SizedBox(height: 18),
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: 8,
                    runSpacing: 8,
                    children: actions,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Interactive Liquid Droplet Lens & Toolbar Glass Pill (for the active
/// scrubbed tab droplet and grouped utility capsule).
class LiquidGlassPill extends StatelessWidget {
  final Widget child;
  final double borderRadius;
  final EdgeInsetsGeometry? padding;
  final Color? accentColor;
  final Offset lightOffset;
  final bool elevatedLens;

  const LiquidGlassPill({
    super.key,
    required this.child,
    this.borderRadius = 999.0,
    this.padding,
    this.accentColor,
    this.lightOffset = const Offset(-0.65, -0.76),
    this.elevatedLens = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cs = Theme.of(context).colorScheme;
    final accent = accentColor ?? cs.primary;
    final radius = BorderRadius.circular(borderRadius);

    return ClipRRect(
      borderRadius: radius,
      child: CustomPaint(
        foregroundPainter: _AppleLiquidVolumePainter(
          borderRadius: borderRadius,
          isDark: isDark,
          lightOffset: lightOffset,
          paintInternalVolume: true,
          rimWidth: elevatedLens ? 1.35 : 1.15,
          causticAccent: AppColors.secondary,
          meniscusStrength: elevatedLens ? 1.45 : 1.0,
        ),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: radius,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: isDark
                  ? [
                      Colors.white.withValues(alpha: elevatedLens ? 0.26 : 0.16),
                      accent.withValues(alpha: elevatedLens ? 0.30 : 0.20),
                    ]
                  : [
                      Colors.white.withValues(alpha: elevatedLens ? 0.72 : 0.54),
                      Colors.white.withValues(alpha: elevatedLens ? 0.26 : 0.22),
                    ],
            ),
            boxShadow: [
              BoxShadow(
                color: accent.withValues(
                  alpha: isDark ? 0.28 : (elevatedLens ? 0.16 : 0.08),
                ),
                blurRadius: elevatedLens ? 16 : 8,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: padding != null ? Padding(padding: padding!, child: child) : child,
        ),
      ),
    );
  }
}

/// Progressive frosted backdrop background for pinned SliverAppBar & AppBar headers.
class LiquidGlassAppBarBackground extends StatelessWidget {
  final double blurSigma;

  const LiquidGlassAppBarBackground({
    super.key,
    this.blurSigma = 18.0,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return RepaintBoundary(
      child: ClipRect(
        child: BackdropFilter(
          filter: ui.ImageFilter.blur(
            sigmaX: blurSigma,
            sigmaY: blurSigma,
            tileMode: ui.TileMode.clamp,
          ),
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: isDark
                    ? [
                        cs.surface.withValues(alpha: 0.50),
                        cs.surface.withValues(alpha: 0.26),
                      ]
                    : [
                        Colors.white.withValues(alpha: 0.44),
                        cs.surface.withValues(alpha: 0.22),
                      ],
              ),
              border: Border(
                bottom: BorderSide(
                  color: Colors.white.withValues(alpha: isDark ? 0.20 : 0.78),
                  width: 0.9,
                ),
              ),
            ),
            child: const SizedBox.expand(),
          ),
        ),
      ),
    );
  }
}

/// Specular curved glass lamination overlay for dark gradient hero cards
/// (such as MedicalCardGradient) preserving 100% of MNIS brand colors.
class LiquidGlassRimOverlay extends StatelessWidget {
  final Widget child;
  final double borderRadius;

  const LiquidGlassRimOverlay({
    super.key,
    required this.child,
    this.borderRadius = 16.0,
  });

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: CustomPaint(
        foregroundPainter: _AppleLiquidVolumePainter(
          borderRadius: borderRadius,
          isDark: true,
          lightOffset: const Offset(-0.65, -0.76),
          paintInternalVolume: true,
          rimWidth: 1.2,
          causticAccent: AppColors.secondaryContainer,
          meniscusStrength: 0.85,
        ),
        child: child,
      ),
    );
  }
}

/// GPU-cached silky MNIS Clinical Light Mesh Canvas built exclusively from
/// MNIS brand tokens (`#00375E`, `#006397`, `#95BFF1`, `#71C0FE`, `#6DFAD2`,
/// `#EAF5FB` / `#091118`) inside its own sibling [RepaintBoundary] so scrolling
/// pages and gestures never trigger background mesh repaints.
class LiquidGlassAmbientBackdrop extends StatelessWidget {
  final Widget child;

  const LiquidGlassAmbientBackdrop({
    super.key,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final baseBg =
        isDark ? const Color(0xFF091118) : const Color(0xFFEAF5FB);

    return ColoredBox(
      color: baseBg,
      child: Stack(
        fit: StackFit.expand,
        children: [
          RepaintBoundary(
            child: CustomPaint(
              isComplex: true,
              painter: _ClinicalSilkMeshPainter(isDark: isDark),
            ),
          ),
          child,
        ],
      ),
    );
  }
}

class _ClinicalSilkMeshPainter extends CustomPainter {
  final bool isDark;
  const _ClinicalSilkMeshPainter({required this.isDark});

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;

    void paintSilkField({
      required Alignment centerAlign,
      required double radiusFactor,
      required Color color,
      required double opacity,
    }) {
      final center = centerAlign.alongSize(size);
      final radius = size.longestSide * radiusFactor;
      final rect = Rect.fromCircle(center: center, radius: radius);
      final paint = Paint()
        ..shader = RadialGradient(
          colors: [
            color.withValues(alpha: opacity),
            color.withValues(alpha: opacity * 0.35),
            color.withValues(alpha: 0.0),
          ],
          stops: const [0.0, 0.55, 1.0],
        ).createShader(rect);
      canvas.drawCircle(center, radius, paint);
    }

    if (isDark) {
      paintSilkField(
        centerAlign: const Alignment(0.82, -0.78),
        radiusFactor: 0.72,
        color: AppColors.primaryContainerDark, // #00497F
        opacity: 0.54,
      );
      paintSilkField(
        centerAlign: const Alignment(-0.85, -0.08),
        radiusFactor: 0.68,
        color: AppColors.secondary, // #006397
        opacity: 0.38,
      );
      paintSilkField(
        centerAlign: const Alignment(0.70, 0.85),
        radiusFactor: 0.70,
        color: AppColors.tertiaryContainer, // #005644
        opacity: 0.32,
      );
    } else {
      paintSilkField(
        centerAlign: const Alignment(0.84, -0.82),
        radiusFactor: 0.74,
        color: AppColors.onPrimaryContainer, // #95BFF1
        opacity: 0.48,
      );
      paintSilkField(
        centerAlign: const Alignment(-0.86, -0.10),
        radiusFactor: 0.70,
        color: AppColors.secondaryContainer, // #71C0FE
        opacity: 0.36,
      );
      paintSilkField(
        centerAlign: const Alignment(0.75, 0.84),
        radiusFactor: 0.66,
        color: AppColors.tertiaryFixed, // #6DFAD2
        opacity: 0.24,
      );
      paintSilkField(
        centerAlign: const Alignment(-0.78, 0.82),
        radiusFactor: 0.68,
        color: AppColors.primaryContainer, // #1F4E79
        opacity: 0.16,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _ClinicalSilkMeshPainter oldDelegate) =>
      oldDelegate.isDark != isDark;
}

/// Paints genuine Apple iOS 26 curved Liquid Glass 3D surface volume:
///  1. Convex upper specular meniscus dome
///  2. Bottom internal caustic glow bounce
///  3. Optical borosilicate inner prism bevel sheen
///  4. Razor-crisp pure-white dual-arc opposing Fresnel rim highlights
class _AppleLiquidVolumePainter extends CustomPainter {
  final double borderRadius;
  final bool isDark;
  final Offset lightOffset;
  final bool paintInternalVolume;
  final double rimWidth;
  final Color causticAccent;
  final double meniscusStrength;

  const _AppleLiquidVolumePainter({
    required this.borderRadius,
    required this.isDark,
    required this.lightOffset,
    required this.paintInternalVolume,
    this.rimWidth = 1.25,
    this.causticAccent = AppColors.secondary,
    this.meniscusStrength = 1.0,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final rect = Offset.zero & size;
    final maxR = math.min(size.width, size.height) * 0.5;
    final effRadius = borderRadius.clamp(0.0, maxR);
    final outerRRect = RRect.fromRectAndRadius(rect, Radius.circular(effRadius));
    final angle = math.atan2(lightOffset.dy, lightOffset.dx);

    if (paintInternalVolume) {
      // 1) Convex 3D upper specular meniscus dome (zero clip-layer allocation)
      final topAlpha =
          ((isDark ? 0.22 : 0.52) * meniscusStrength).clamp(0.0, 0.74);
      final meniscusPaint = Paint()
        ..shader = RadialGradient(
          center: Alignment(lightOffset.dx * 0.35, -1.42),
          radius: 1.35,
          colors: [
            Colors.white.withValues(alpha: topAlpha),
            Colors.white.withValues(alpha: topAlpha * 0.26),
            Colors.transparent,
          ],
          stops: const [0.0, 0.48, 1.0],
        ).createShader(rect);
      canvas.drawRRect(outerRRect, meniscusPaint);

      // 2) Curved bottom internal caustic bounce
      final causticAlpha =
          ((isDark ? 0.18 : 0.30) * meniscusStrength).clamp(0.0, 0.44);
      final causticPaint = Paint()
        ..shader = RadialGradient(
          center: Alignment(-lightOffset.dx * 0.25, 1.42),
          radius: 1.08,
          colors: [
            (isDark ? causticAccent : Colors.white)
                .withValues(alpha: causticAlpha),
            causticAccent.withValues(alpha: causticAlpha * 0.38),
            Colors.transparent,
          ],
          stops: const [0.0, 0.52, 1.0],
        ).createShader(rect);
      canvas.drawRRect(outerRRect, causticPaint);

      // 3) Optical borosilicate inner prism bevel sheen + inner depth edge
      final innerRect = rect.deflate(rimWidth * 1.45);
      if (innerRect.width > 4 && innerRect.height > 4) {
        final innerRRect = RRect.fromRectAndRadius(
          innerRect,
          Radius.circular((effRadius - rimWidth * 1.45).clamp(0.0, effRadius)),
        );
        final prismAlpha = isDark ? 0.20 : 0.28;
        final prismPaint = Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.05
          ..shader = SweepGradient(
            center: Alignment.center,
            transform: GradientRotation(angle + 0.12),
            colors: [
              AppColors.secondaryContainer.withValues(alpha: prismAlpha),
              Colors.white.withValues(alpha: prismAlpha * 0.6),
              Colors.transparent,
              AppColors.tertiaryFixed.withValues(alpha: prismAlpha * 0.55),
              Colors.white.withValues(alpha: prismAlpha * 0.25),
              Colors.transparent,
              AppColors.secondaryContainer.withValues(alpha: prismAlpha),
            ],
            stops: const [0.0, 0.14, 0.30, 0.50, 0.64, 0.78, 1.0],
          ).createShader(innerRect);
        canvas.drawRRect(innerRRect, prismPaint);
      }
    }

    // 4) Razor-crisp opposing pure-white dual-arc Fresnel rim
    final strokeRect = rect.deflate(rimWidth * 0.5);
    final strokeRRect = RRect.fromRectAndRadius(
      strokeRect,
      Radius.circular((effRadius - rimWidth * 0.5).clamp(0.0, effRadius)),
    );

    final primaryAlpha = isDark ? 0.50 : 0.98;
    final bounceAlpha = isDark ? 0.28 : 0.64;
    final flatSideAlpha = isDark ? 0.04 : 0.06;

    final sweep = SweepGradient(
      center: Alignment.center,
      transform: GradientRotation(angle),
      colors: [
        Colors.white.withValues(alpha: primaryAlpha),
        Colors.white.withValues(alpha: primaryAlpha * 0.48),
        Colors.white.withValues(alpha: flatSideAlpha),
        Colors.white.withValues(alpha: bounceAlpha),
        Colors.white.withValues(alpha: bounceAlpha * 0.42),
        Colors.white.withValues(alpha: flatSideAlpha),
        Colors.white.withValues(alpha: primaryAlpha),
      ],
      stops: const [0.0, 0.12, 0.30, 0.50, 0.62, 0.80, 1.0],
    );

    final rimPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = rimWidth
      ..shader = sweep.createShader(rect);

    canvas.drawRRect(strokeRRect, rimPaint);
  }

  @override
  bool shouldRepaint(covariant _AppleLiquidVolumePainter oldDelegate) =>
      oldDelegate.borderRadius != borderRadius ||
      oldDelegate.isDark != isDark ||
      oldDelegate.lightOffset != lightOffset ||
      oldDelegate.paintInternalVolume != paintInternalVolume ||
      oldDelegate.rimWidth != rimWidth ||
      oldDelegate.causticAccent != causticAccent ||
      oldDelegate.meniscusStrength != meniscusStrength;
}
