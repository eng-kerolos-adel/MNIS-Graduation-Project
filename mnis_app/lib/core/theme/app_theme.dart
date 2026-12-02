import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'app_colors.dart';
import 'app_typography.dart';

abstract class AppTheme {
  // ── Shared shape ──────────────────────────────────────────────────────────
  static final _shapes = const RoundedRectangleBorder(
    borderRadius: BorderRadius.all(Radius.circular(8)),
  );

  // ═══════════════════════════════════════════════════════════════════════
  // LIGHT THEME
  // ═══════════════════════════════════════════════════════════════════════
  static ThemeData get light {
    final colorScheme = const ColorScheme(
      brightness: Brightness.light,
      primary: AppColors.primary,
      onPrimary: AppColors.onPrimary,
      primaryContainer: AppColors.primaryContainer,
      onPrimaryContainer: AppColors.onPrimaryContainer,
      secondary: AppColors.secondary,
      onSecondary: AppColors.onSecondary,
      secondaryContainer: AppColors.secondaryContainer,
      onSecondaryContainer: AppColors.onSecondaryContainer,
      tertiary: AppColors.tertiary,
      onTertiary: AppColors.onTertiary,
      tertiaryContainer: AppColors.tertiaryContainer,
      onTertiaryContainer: AppColors.onTertiaryContainer,
      error: AppColors.error,
      onError: AppColors.onError,
      errorContainer: AppColors.errorContainer,
      onErrorContainer: AppColors.onErrorContainer,
      surface: AppColors.surface,
      onSurface: AppColors.onSurface,
      onSurfaceVariant: AppColors.onSurfaceVariant,
      outline: AppColors.outline,
      outlineVariant: AppColors.outlineVariant,
      inverseSurface: AppColors.inverseSurface,
      onInverseSurface: AppColors.inverseOnSurface,
      inversePrimary: AppColors.inversePrimary,
      surfaceTint: AppColors.surfaceTint,
    );

    return _buildTheme(colorScheme, Brightness.light);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // DARK THEME
  // ═══════════════════════════════════════════════════════════════════════
  static ThemeData get dark {
    final colorScheme = const ColorScheme(
      brightness: Brightness.dark,
      primary: AppColors.primaryDark,
      onPrimary: AppColors.onPrimaryDark,
      primaryContainer: AppColors.primaryContainerDark,
      onPrimaryContainer: AppColors.onPrimaryContainerDark,
      secondary: AppColors.secondaryDark,
      onSecondary: AppColors.onSecondaryDark,
      secondaryContainer: AppColors.secondaryContainerDark,
      onSecondaryContainer: AppColors.onSecondaryContainerDark,
      tertiary: AppColors.tertiaryDark,
      onTertiary: AppColors.onTertiaryDark,
      tertiaryContainer: AppColors.tertiaryContainerDark,
      onTertiaryContainer: AppColors.onTertiaryContainerDark,
      error: AppColors.errorDark,
      onError: AppColors.onErrorDark,
      errorContainer: AppColors.errorContainerDark,
      onErrorContainer: AppColors.onErrorContainerDark,
      surface: AppColors.surfaceDark,
      onSurface: AppColors.onSurfaceDark,
      onSurfaceVariant: AppColors.onSurfaceVariantDark,
      outline: AppColors.outlineDark,
      outlineVariant: AppColors.outlineVariantDark,
      inverseSurface: AppColors.onSurfaceDark,
      onInverseSurface: AppColors.surfaceDark,
      inversePrimary: AppColors.primary,
      surfaceTint: AppColors.primaryDark,
    );

    return _buildTheme(colorScheme, Brightness.dark);
  }

  static ThemeData _buildTheme(ColorScheme cs, Brightness brightness) {
    final isDark = brightness == Brightness.dark;

    return ThemeData(
      useMaterial3: true,
      colorScheme: cs,
      brightness: brightness,

      // ── Scaffold ──────────────────────────────────────────────────────────
      scaffoldBackgroundColor: cs.surface,

      // ── AppBar ────────────────────────────────────────────────────────────
      appBarTheme: AppBarTheme(
        backgroundColor: cs.surface.withOpacity(0.9),
        foregroundColor: cs.onSurface,
        elevation: 0,
        scrolledUnderElevation: 1,
        shadowColor: cs.primary.withOpacity(0.08),
        surfaceTintColor: Colors.transparent,
        systemOverlayStyle:
            isDark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
        titleTextStyle: AppTypography.headlineSm.copyWith(color: cs.onSurface),
        iconTheme: IconThemeData(color: cs.onSurface),
      ),

      // ── Navigation Bar (bottom) ──────────────────────────────────────────
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: isDark
            ? AppColors.surfaceContainerLowDark
            : AppColors.surfaceContainerLowest,
        indicatorColor: cs.primaryContainer.withOpacity(0.3),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return AppTypography.labelSm.copyWith(color: cs.primary);
          }
          return AppTypography.labelSm.copyWith(color: cs.onSurfaceVariant);
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) {
            return IconThemeData(color: cs.primary, size: 24);
          }
          return IconThemeData(color: cs.onSurfaceVariant, size: 24);
        }),
        elevation: 3,
        height: 72,
      ),

      // ── Card ──────────────────────────────────────────────────────────────
      cardTheme: CardThemeData(
        color: isDark
            ? AppColors.surfaceContainerLowDark
            : AppColors.surfaceContainerLowest,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(
            color: isDark
                ? AppColors.outlineVariantDark.withValues(alpha: 0.35)
                : AppColors.outlineVariant.withValues(alpha: 0.35),
          ),
        ),
        shadowColor: AppColors.primary.withValues(alpha: 0.05),
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      ),

      // ── Dialog ────────────────────────────────────────────────────────────
      dialogTheme: DialogThemeData(
        backgroundColor: isDark
            ? AppColors.surfaceContainerLowDark
            : AppColors.surfaceContainerLowest,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: BorderSide(
            color: isDark
                ? AppColors.outlineVariantDark.withValues(alpha: 0.35)
                : AppColors.outlineVariant.withValues(alpha: 0.35),
          ),
        ),
      ),

      // ── Elevated Button ───────────────────────────────────────────────────
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: cs.primary,
          foregroundColor: cs.onPrimary,
          minimumSize: const Size(double.infinity, 52),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(
              color: Colors.white.withValues(alpha: isDark ? 0.22 : 0.34),
              width: 1.0,
            ),
          ),
          textStyle: AppTypography.headlineSm,
          elevation: 2,
          shadowColor: AppColors.primary.withValues(alpha: 0.26),
        ),
      ),

      // ── Filled Button ─────────────────────────────────────────────────────
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(
              color: Colors.white.withValues(alpha: isDark ? 0.18 : 0.28),
              width: 0.9,
            ),
          ),
          textStyle: AppTypography.labelLg,
        ),
      ),

      // ── Outlined Button ──────────────────────────────────────────────────
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: cs.secondary,
          backgroundColor: isDark
              ? Colors.white.withValues(alpha: 0.06)
              : Colors.white.withValues(alpha: 0.72),
          minimumSize: const Size(double.infinity, 52),
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          side: BorderSide(
            color: cs.secondary.withValues(alpha: 0.45),
            width: 1.2,
          ),
          textStyle: AppTypography.headlineSm,
        ),
      ),

      // ── Text Button ───────────────────────────────────────────────────────
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: cs.secondary,
          textStyle: AppTypography.labelLg,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),

      // ── Floating Action Button ────────────────────────────────────────────
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: cs.primary,
        foregroundColor: cs.onPrimary,
        elevation: 4,
        shape: const StadiumBorder(),
      ),

      // ── Input Decoration ──────────────────────────────────────────────────
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark
            ? AppColors.surfaceContainerLowDark.withValues(alpha: 0.46)
            : Colors.white.withValues(alpha: 0.52),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(
              color: Colors.white.withValues(alpha: isDark ? 0.16 : 0.70)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.16)
                : Colors.white.withValues(alpha: 0.78),
          ),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: cs.secondary, width: 1.8),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: cs.error),
        ),
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        hintStyle: AppTypography.bodyMd.copyWith(
            color: isDark ? AppColors.outlineDark : AppColors.outline),
        labelStyle: AppTypography.labelLg.copyWith(color: cs.onSurfaceVariant),
      ),

      // ── Chip ─────────────────────────────────────────────────────────────
      chipTheme: ChipThemeData(
        backgroundColor: isDark
            ? AppColors.surfaceContainerHighDark.withValues(alpha: 0.72)
            : Colors.white.withValues(alpha: 0.84),
        selectedColor: cs.primary,
        labelStyle: AppTypography.labelMd,
        shape: const StadiumBorder(),
        side: BorderSide(
          color: (isDark ? AppColors.outlineVariantDark : AppColors.outlineVariant)
              .withValues(alpha: 0.35),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      ),

      // ── Divider ──────────────────────────────────────────────────────────
      dividerTheme: DividerThemeData(
        color: isDark ? AppColors.outlineVariantDark : AppColors.outlineVariant,
        thickness: 1,
        space: 1,
      ),

      // ── List Tile ────────────────────────────────────────────────────────
      listTileTheme: ListTileThemeData(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        titleTextStyle: AppTypography.bodyMd.copyWith(color: cs.onSurface),
        subtitleTextStyle:
            AppTypography.bodySm.copyWith(color: cs.onSurfaceVariant),
        iconColor: cs.onSurfaceVariant,
      ),

      // ── Text Styles ──────────────────────────────────────────────────────
      textTheme: TextTheme(
        displayLarge: AppTypography.displayLg.copyWith(color: cs.onSurface),
        displayMedium:
            AppTypography.displayLgMobile.copyWith(color: cs.onSurface),
        headlineLarge: AppTypography.headlineLg.copyWith(color: cs.onSurface),
        headlineMedium: AppTypography.headlineMd.copyWith(color: cs.onSurface),
        headlineSmall: AppTypography.headlineSm.copyWith(color: cs.onSurface),
        bodyLarge: AppTypography.bodyLg.copyWith(color: cs.onSurface),
        bodyMedium: AppTypography.bodyMd.copyWith(color: cs.onSurface),
        bodySmall: AppTypography.bodySm.copyWith(color: cs.onSurfaceVariant),
        labelLarge: AppTypography.labelLg.copyWith(color: cs.onSurface),
        labelMedium: AppTypography.labelMd.copyWith(color: cs.onSurfaceVariant),
        labelSmall: AppTypography.labelSm.copyWith(color: cs.onSurfaceVariant),
      ),

      // ── Page Transitions ─────────────────────────────────────────────────
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CupertinoPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),
    );
  }
}

/// Extension for quick surface color lookups per design system hierarchy.
extension ColorSchemeX on ColorScheme {
  Color get surfaceContainerLowest => brightness == Brightness.dark
      ? AppColors.surfaceContainerLowestDark
      : AppColors.surfaceContainerLowest;

  Color get surfaceContainerLow => brightness == Brightness.dark
      ? AppColors.surfaceContainerLowDark
      : AppColors.surfaceContainerLow;

  Color get surfaceContainer => brightness == Brightness.dark
      ? AppColors.surfaceContainerDark
      : AppColors.surfaceContainer;

  Color get surfaceContainerHigh => brightness == Brightness.dark
      ? AppColors.surfaceContainerHighDark
      : AppColors.surfaceContainerHigh;

  Color get surfaceContainerHighest => brightness == Brightness.dark
      ? AppColors.surfaceContainerHighestDark
      : AppColors.surfaceContainerHighest;

  Color get tertiaryFixed => brightness == Brightness.dark
      ? AppColors.tertiaryFixed
      : AppColors.tertiaryFixed;

  Color get tertiaryFixedDim => AppColors.tertiaryFixedDim;

  Color get secondaryFixed => brightness == Brightness.dark
      ? AppColors.secondaryContainerDark
      : AppColors.secondaryFixed;

  Color get primaryFixedDim => AppColors.primaryFixedDim;
}


