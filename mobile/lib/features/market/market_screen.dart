import 'package:fl_chart/fl_chart.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../core/api_exception.dart';
import '../../core/theme.dart';
import '../../data/api_repository.dart';
import '../../data/models/models.dart';
import '../../widgets/ob_app_ui.dart';
import '../../widgets/ob_widgets.dart';

/// Market — mengikuti board app-08 (mode app web): judul besar + tombol kalender & cari,
/// pil kelas aset, kartu ringkasan dengan grafik area, segmen Top gainer / Top loser / Teraktif,
/// dan baris instrumen (lencana, nama, harga, pil perubahan).
class MarketScreen extends StatefulWidget {
  const MarketScreen({super.key});

  @override
  State<MarketScreen> createState() => _MarketScreenState();
}

const _classes = <(String, String)>[
  ('equity', 'Saham AS'),
  ('crypto', 'Crypto'),
  ('forex', 'Forex'),
  ('commodity', 'Komoditas'),
];

class _MarketScreenState extends State<MarketScreen> {
  List<Instrument> _instruments = [];
  Map<String, Quote> _quotes = {};
  final Map<String, List<Candle>> _spark = {};
  int _cls = 0;
  int _sort = 0; // 0 gainer, 1 loser, 2 teraktif
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = _instruments.isEmpty;
      _error = null;
    });
    try {
      final repo = context.read<ApiRepository>();
      final list = await repo.instruments();
      final quotes = await repo.quotes(list.map((e) => e.symbol).toList());
      final map = <String, Quote>{};
      for (final q in quotes) {
        if (q.quote != null) map[q.instrument.symbol] = q.quote!;
      }
      if (!mounted) return;
      setState(() {
        _instruments = list;
        _quotes = map;
        _loading = false;
        // Pilih kelas pertama yang punya instrumen.
        final idx = _classes.indexWhere((c) => list.any((i) => i.assetClass == c.$1));
        if (idx >= 0 && !list.any((i) => i.assetClass == _classes[_cls].$1)) _cls = idx;
      });
      _loadSpark();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  Future<void> _loadSpark() async {
    final lead = _lead;
    if (lead == null || _spark.containsKey(lead.symbol)) return;
    try {
      final c = await context.read<ApiRepository>().candles(lead.symbol, interval: '1day', limit: 30);
      if (!mounted) return;
      setState(() => _spark[lead.symbol] = c);
    } catch (_) {
      // Grafik ringkasan opsional.
    }
  }

  List<Instrument> get _inClass => _instruments.where((e) => e.assetClass == _classes[_cls].$1).toList();

  Instrument? get _lead {
    final l = _inClass;
    return l.isEmpty ? null : l.first;
  }

  List<Instrument> get _sorted {
    final l = _inClass.where((e) => _quotes[e.symbol] != null).toList();
    double pct(Instrument i) => _quotes[i.symbol]!.changePercent;
    switch (_sort) {
      case 0:
        l.sort((a, b) => pct(b).compareTo(pct(a)));
      case 1:
        l.sort((a, b) => pct(a).compareTo(pct(b)));
      default:
        l.sort((a, b) => _quotes[b.symbol]!.volume.compareTo(_quotes[a.symbol]!.volume));
    }
    final noQuote = _inClass.where((e) => _quotes[e.symbol] == null);
    return [...l, ...noQuote];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              child: Row(
                children: [
                  const Expanded(
                    child: Text('Market', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
                  ),
                  ObCircleButton(
                    icon: Icons.calendar_month_outlined,
                    tooltip: 'Kalender ekonomi',
                    onTap: () => context.push('/kalender'),
                  ),
                  const SizedBox(width: 10),
                  ObCircleButton(icon: Icons.search, tooltip: 'Cari', onTap: () => context.go('/cari')),
                ],
              ),
            ),
            ObPillTabs(
              labels: _classes.map((c) => c.$2).toList(),
              index: _cls,
              onChanged: (i) {
                setState(() => _cls = i);
                _loadSpark();
              },
            ),
            const SizedBox(height: 12),
            const Divider(height: 1, color: ObColors.border),
            Expanded(
              child: _loading
                  ? const ObLoading()
                  : _error != null && _instruments.isEmpty
                      ? ObErrorView(
                          message: _error is ApiException ? (_error as ApiException).message : 'Gagal memuat market',
                          onRetry: _load,
                        )
                      : RefreshIndicator(
                          color: ObColors.brand,
                          onRefresh: _load,
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
                            children: [
                              if (_lead != null) _summary(_lead!),
                              const SizedBox(height: 20),
                              ObSegmented(
                                labels: const ['Top gainer', 'Top loser', 'Teraktif'],
                                index: _sort,
                                onChanged: (i) => setState(() => _sort = i),
                              ),
                              const SizedBox(height: 8),
                              if (_inClass.isEmpty)
                                const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 24),
                                  child: Text('Data pasar belum tersedia.', style: TextStyle(color: ObColors.textSecondary)),
                                )
                              else
                                ..._sorted.map(_row),
                            ],
                          ),
                        ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _summary(Instrument i) {
    final q = _quotes[i.symbol];
    final up = q == null || q.isUp;
    final color = up ? const Color(0xFF16A34A) : const Color(0xFFE5484D);
    final candles = _spark[i.symbol] ?? const <Candle>[];
    return InkWell(
      onTap: () => context.push('/market/${i.symbol}'),
      borderRadius: BorderRadius.circular(24),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          border: Border.all(color: ObColors.border),
          borderRadius: BorderRadius.circular(24),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${i.symbol} · ${i.name}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, color: ObColors.textSecondary),
                  ),
                ),
                if (i.exchange.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: ObColors.canvas, borderRadius: BorderRadius.circular(999)),
                    child: Text(i.exchange, style: const TextStyle(fontSize: 11, color: ObColors.textSecondary)),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              q == null ? '—' : obPrice(q.price),
              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w500, fontFamily: 'RobotoMono', letterSpacing: -0.5),
            ),
            if (q != null)
              Text(
                '${up ? '▲' : '▼'} ${up ? '+' : '−'}${obPrice(q.change.abs())} (${obPct(q.changePercent)}) hari ini',
                style: TextStyle(fontSize: 14, color: up ? ObColors.up : const Color(0xFFDC2626)),
              ),
            const SizedBox(height: 12),
            SizedBox(
              height: 80,
              child: candles.length < 2
                  ? const SizedBox.shrink()
                  : LineChart(
                      LineChartData(
                        gridData: const FlGridData(show: false),
                        titlesData: const FlTitlesData(show: false),
                        borderData: FlBorderData(show: false),
                        lineTouchData: const LineTouchData(enabled: false),
                        lineBarsData: [
                          LineChartBarData(
                            spots: [for (var k = 0; k < candles.length; k++) FlSpot(k.toDouble(), candles[k].close)],
                            isCurved: false,
                            color: color,
                            barWidth: 2,
                            dotData: const FlDotData(show: false),
                            belowBarData: BarAreaData(show: true, color: color.withValues(alpha: 0.12)),
                          ),
                        ],
                      ),
                    ),
            ),
            if (q != null) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  _stat('Tertinggi', obPrice(q.high)),
                  const SizedBox(width: 8),
                  _stat('Terendah', obPrice(q.low)),
                  const SizedBox(width: 8),
                  _stat('Tutup lalu', obPrice(q.previousClose)),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _stat(String k, String v) => Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(color: ObColors.surface, borderRadius: BorderRadius.circular(14)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(k, style: const TextStyle(fontSize: 11, color: ObColors.textSecondary)),
              const SizedBox(height: 2),
              Text(v, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontFamily: 'RobotoMono')),
            ],
          ),
        ),
      );

  Widget _row(Instrument i) {
    final q = _quotes[i.symbol];
    return InkWell(
      onTap: () => context.push('/market/${i.symbol}'),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: ObColors.border))),
        child: Row(
          children: [
            ObSymbolBadge(symbol: i.symbol, assetClass: i.assetClass),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(i.symbol, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 2),
                  Text(
                    i.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, color: ObColors.textSecondary),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  q == null ? '—' : obPrice(q.price),
                  style: const TextStyle(fontSize: 16, fontFamily: 'RobotoMono', fontWeight: FontWeight.w500),
                ),
                const SizedBox(height: 4),
                if (q != null) ObChangePill(percent: q.changePercent),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
