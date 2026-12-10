// Komponen UI yang meniru mode app web OceanPedia (board app-05 Beranda, app-08 Market,
// app-09 Detail Market, app-20 Akun): tombol bulat, pil tab, kontrol segmen, pil perubahan
// harga, lencana simbol, ticker LIVE, dan wordmark OceanBird.
import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';

import '../core/theme.dart';
import '../data/models/models.dart';

/// Format angka gaya Indonesia (7.284,16) seperti di web.
String obPrice(double v) {
  final abs = v.abs();
  final digits = abs == 0
      ? 2
      : abs < 10
          ? 4
          : abs < 1000
              ? 2
              : abs < 100000
                  ? 2
                  : 0;
  return NumberFormat.decimalPatternDigits(locale: 'id_ID', decimalDigits: digits).format(v);
}

String obPct(double v) =>
    '${v >= 0 ? '+' : '−'}${NumberFormat.decimalPatternDigits(locale: 'id_ID', decimalDigits: 2).format(v.abs())}%';

/// Wordmark "Ocean" hitam + "Bird" biru.
class ObWordmark extends StatelessWidget {
  const ObWordmark({super.key, this.size = 22, this.light = false});

  final double size;
  final bool light;

  @override
  Widget build(BuildContext context) {
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(text: 'Ocean', style: TextStyle(color: light ? ObColors.white : ObColors.text)),
          TextSpan(text: 'Bird', style: TextStyle(color: light ? ObColors.white : ObColors.brand)),
        ],
      ),
      style: TextStyle(fontSize: size, fontWeight: FontWeight.w900, letterSpacing: -0.4),
    );
  }
}

/// Tombol ikon bulat 44px berbingkai (header app web), opsional lencana angka merah.
class ObCircleButton extends StatelessWidget {
  const ObCircleButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.badge = 0,
    this.tooltip,
    this.filled,
    this.iconColor,
  });

  final IconData icon;
  final VoidCallback onTap;
  final int badge;
  final String? tooltip;
  final Color? filled;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    final btn = Material(
      color: filled ?? ObColors.white,
      shape: CircleBorder(side: BorderSide(color: filled == null ? ObColors.border : filled!)),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(
          width: 44,
          height: 44,
          child: Icon(icon, size: 22, color: iconColor ?? ObColors.text),
        ),
      ),
    );
    return Semantics(
      button: true,
      label: tooltip,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          btn,
          if (badge > 0)
            Positioned(
              right: -2,
              top: -2,
              child: Container(
                constraints: const BoxConstraints(minWidth: 18),
                height: 18,
                padding: const EdgeInsets.symmetric(horizontal: 5),
                decoration: BoxDecoration(
                  color: const Color(0xFFEF4444),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: ObColors.white, width: 2),
                ),
                alignment: Alignment.center,
                child: Text(
                  badge > 9 ? '9+' : '$badge',
                  style: const TextStyle(color: ObColors.white, fontSize: 10, fontWeight: FontWeight.w700, height: 1),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Baris pil yang bisa digeser: terpilih = biru penuh, lainnya putih berbingkai.
class ObPillTabs extends StatelessWidget {
  const ObPillTabs({
    super.key,
    required this.labels,
    required this.index,
    required this.onChanged,
    this.padding = const EdgeInsets.symmetric(horizontal: 20),
    this.height = 44,
  });

  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;
  final EdgeInsets padding;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: padding,
        itemCount: labels.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final on = i == index;
          return Material(
            color: on ? ObColors.brand : ObColors.white,
            shape: StadiumBorder(side: BorderSide(color: on ? ObColors.brand : ObColors.border)),
            child: InkWell(
              customBorder: const StadiumBorder(),
              onTap: () => onChanged(i),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18),
                child: Center(
                  child: Text(
                    labels[i],
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: on ? FontWeight.w700 : FontWeight.w500,
                      color: on ? ObColors.white : ObColors.text,
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Kontrol segmen abu-abu dengan pilihan putih (Top gainer / Top loser / Teraktif).
class ObSegmented extends StatelessWidget {
  const ObSegmented({super.key, required this.labels, required this.index, required this.onChanged});

  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 44,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: ObColors.canvas, borderRadius: BorderRadius.circular(999)),
      child: Row(
        children: List.generate(labels.length, (i) {
          final on = i == index;
          return Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onChanged(i),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                decoration: BoxDecoration(
                  color: on ? ObColors.white : Colors.transparent,
                  borderRadius: BorderRadius.circular(999),
                ),
                alignment: Alignment.center,
                child: Text(
                  labels[i],
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: on ? FontWeight.w700 : FontWeight.w500,
                    color: on ? ObColors.text : ObColors.textSecondary,
                  ),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}

/// Pil perubahan harga: hijau muda ▲ / merah muda ▼.
class ObChangePill extends StatelessWidget {
  const ObChangePill({super.key, required this.percent, this.fontSize = 12});

  final double percent;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final up = percent >= 0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: up ? const Color(0xFFDCF5E4) : const Color(0xFFFDE2E2),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        '${up ? '▲' : '▼'} ${obPct(percent)}',
        style: TextStyle(
          fontSize: fontSize,
          fontWeight: FontWeight.w500,
          color: up ? ObColors.up : const Color(0xFFDC2626),
          fontFamily: 'RobotoMono',
        ),
      ),
    );
  }
}

/// Lencana bulat berisi singkatan simbol, warnanya mengikuti kelas aset.
class ObSymbolBadge extends StatelessWidget {
  const ObSymbolBadge({super.key, required this.symbol, this.assetClass = '', this.size = 40});

  final String symbol;
  final String assetClass;
  final double size;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (assetClass) {
      'crypto' => (const Color(0xFFFFF4DB), const Color(0xFFB45309)),
      'forex' => (const Color(0xFFDDF3EE), const Color(0xFF0F766E)),
      'commodity' => (const Color(0xFFFDE8D8), const Color(0xFFC2410C)),
      _ => (ObColors.brandChip, const Color(0xFF1E40AF)),
    };
    final label = symbol.length > 4 ? symbol.substring(0, 4) : symbol;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: Text(
        label,
        style: TextStyle(fontSize: size * 0.22, fontWeight: FontWeight.w700, color: fg),
      ),
    );
  }
}

/// Strip ticker "● LIVE  SYM harga ▲ +x%" yang berjalan otomatis.
class ObLiveTicker extends StatefulWidget {
  const ObLiveTicker({super.key, required this.items, this.onTap});

  final List<QuoteItem> items;
  final ValueChanged<String>? onTap;

  @override
  State<ObLiveTicker> createState() => _ObLiveTickerState();
}

class _ObLiveTickerState extends State<ObLiveTicker> with SingleTickerProviderStateMixin {
  final _scroll = ScrollController();
  late final AnimationController _ac;

  @override
  void initState() {
    super.initState();
    _ac = AnimationController(vsync: this, duration: const Duration(seconds: 1))
      ..addListener(_tick)
      ..repeat();
  }

  void _tick() {
    if (!_scroll.hasClients) return;
    final pos = _scroll.position;
    if (pos.maxScrollExtent <= 0) return;
    // ±30 px per detik; kembali ke awal setelah mencapai ujung.
    var next = pos.pixels + 0.5;
    if (next >= pos.maxScrollExtent) next = 0;
    _scroll.jumpTo(next);
  }

  @override
  void dispose() {
    _ac.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final items = widget.items.where((e) => e.quote != null).toList();
    if (items.isEmpty) return const SizedBox.shrink();
    return Container(
      height: 40,
      decoration: const BoxDecoration(
        border: Border.symmetric(horizontal: BorderSide(color: ObColors.border)),
      ),
      child: Row(
        children: [
          const Padding(
            padding: EdgeInsets.only(left: 20, right: 12),
            child: Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(color: Color(0xFFEF4444), shape: BoxShape.circle),
                  child: SizedBox(width: 7, height: 7),
                ),
                SizedBox(width: 6),
                Text('LIVE', style: TextStyle(color: Color(0xFFDC2626), fontSize: 12, fontWeight: FontWeight.w700)),
              ],
            ),
          ),
          Expanded(
            child: ListView.separated(
              controller: _scroll,
              scrollDirection: Axis.horizontal,
              // Daftar diulang agar putaran terasa menyambung.
              itemCount: items.length * 3,
              separatorBuilder: (_, __) => const SizedBox(width: 22),
              itemBuilder: (_, i) {
                final it = items[i % items.length];
                final q = it.quote!;
                final up = q.isUp;
                return GestureDetector(
                  onTap: widget.onTap == null ? null : () => widget.onTap!(it.instrument.symbol),
                  child: Center(
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(text: '${it.instrument.symbol} ', style: const TextStyle(fontWeight: FontWeight.w700)),
                          TextSpan(text: '${obPrice(q.price)} '),
                          TextSpan(
                            text: '${up ? '▲' : '▼'} ${obPct(q.changePercent)}',
                            style: TextStyle(color: up ? ObColors.up : const Color(0xFFDC2626)),
                          ),
                        ],
                      ),
                      style: const TextStyle(fontSize: 12, fontFamily: 'RobotoMono', color: ObColors.text),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Lingkaran "story" ala beranda app web (Live, Short, pasar).
class ObStoryCircle extends StatelessWidget {
  const ObStoryCircle({
    super.key,
    required this.label,
    required this.icon,
    required this.onTap,
    this.live = false,
    this.colors = const [Color(0xFF4285F4), Color(0xFF7DB4FF)],
  });

  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final bool live;
  final List<Color> colors;

  @override
  Widget build(BuildContext context) {
    final ring = live ? const [Color(0xFFEF4444), Color(0xFFF97316)] : const [Color(0xFF2F74EB), Color(0xFF7DB4FF)];
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: 78,
        child: Column(
          children: [
            Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.bottomCenter,
              children: [
                Container(
                  width: 72,
                  height: 72,
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(colors: ring)),
                  child: Container(
                    padding: const EdgeInsets.all(3),
                    decoration: const BoxDecoration(shape: BoxShape.circle, color: ObColors.white),
                    child: Container(
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: live ? const [Color(0xFFF97316), Color(0xFFEF4444)] : colors,
                        ),
                      ),
                      child: Icon(icon, color: ObColors.white, size: 26),
                    ),
                  ),
                ),
                if (live)
                  Positioned(
                    bottom: -6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: const Color(0xFFEF4444),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: ObColors.white, width: 2),
                      ),
                      child: const Text('LIVE', style: TextStyle(color: ObColors.white, fontSize: 9, fontWeight: FontWeight.w700)),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: ObColors.text)),
          ],
        ),
      ),
    );
  }
}
