import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

/// A patient photo supporting live webcam JPEG/PNG data-URIs as well as HTTPS URLs,
/// falling back to a plain person icon when no verified photo is on file yet.
class PatientAvatar extends StatelessWidget {
  final String? url;
  final double size;
  final BorderRadius borderRadius;
  const PatientAvatar({
    super.key,
    required this.url,
    this.size = 64,
    this.borderRadius = const BorderRadius.all(Radius.circular(12)),
  });

  static final Map<String, Uint8List> _dataUriCache = <String, Uint8List>{};
  static const int _maxCacheEntries = 24;

  static Uint8List? _tryDecodeDataUri(String raw) {
    final cached = _dataUriCache.remove(raw);
    if (cached != null) {
      // Re-insert to maintain LRU order.
      _dataUriCache[raw] = cached;
      return cached;
    }
    final comma = raw.indexOf(',');
    if (comma < 0 || comma + 1 >= raw.length) return null;
    try {
      final decoded = base64Decode(raw.substring(comma + 1).trim());
      if (_dataUriCache.length >= _maxCacheEntries) {
        _dataUriCache.remove(_dataUriCache.keys.first);
      }
      _dataUriCache[raw] = decoded;
      return decoded;
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final placeholder = Container(
      width: size,
      height: size,
      color: cs.surfaceContainerHigh,
      child: Icon(Icons.person, color: cs.onSurfaceVariant, size: size * 0.55),
    );
    if (url == null || url!.isEmpty) {
      return ClipRRect(borderRadius: borderRadius, child: placeholder);
    }
    final cachePx = (size * 2).round().clamp(1, 512);
    if (url!.startsWith('data:image/')) {
      final bytes = _tryDecodeDataUri(url!);
      if (bytes == null) {
        return ClipRRect(borderRadius: borderRadius, child: placeholder);
      }
      return ClipRRect(
        borderRadius: borderRadius,
        child: Image.memory(
          bytes,
          width: size,
          height: size,
          cacheWidth: cachePx,
          cacheHeight: cachePx,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => placeholder,
        ),
      );
    }
    return ClipRRect(
      borderRadius: borderRadius,
      child: Image.network(
        url!,
        width: size,
        height: size,
        cacheWidth: cachePx,
        cacheHeight: cachePx,
        fit: BoxFit.cover,
        loadingBuilder: (_, child, progress) =>
            progress == null ? child : placeholder,
        errorBuilder: (_, __, ___) => placeholder,
      ),
    );
  }
}


