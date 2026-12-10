import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../core/api_exception.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../data/api_repository.dart';
import '../../data/models/models.dart';
import '../../widgets/ob_app_ui.dart';
import '../../widgets/ob_widgets.dart';

/// Beranda — mengikuti board app-05 (mode app web): header logo + kalender + notifikasi,
/// ticker LIVE, story (Live, Short, pasar), pil kategori, kartu Top Story bergeser, lalu daftar berita.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  HomeData? _data;
  List<QuoteItem> _ticker = [];
  int _unread = 0;
  Object? _error;
  bool _loading = true;
  int _tab = 0; // 0 = Untuk kamu, 1 = Terkini, 2+ = kategori
  int _hero = 0;
  final _heroCtrl = PageController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _heroCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = _data == null;
      _error = null;
    });
    try {
      final repo = context.read<ApiRepository>();
      final loggedIn = context.read<SessionStore>().isLoggedIn;
      final home = await repo.home();
      final instruments = await repo.instruments();
      final pick = instruments.take(12).map((e) => e.symbol).toList();
      final quotes = pick.isEmpty ? <QuoteItem>[] : await repo.quotes(pick);
      var unread = 0;
      if (loggedIn) {
        try {
          final n = await repo.notifications();
          unread = n.where((e) => e.readAt == null).length;
        } catch (_) {
          // Lencana notifikasi tidak wajib.
        }
      }
      if (!mounted) return;
      setState(() {
        _data = home;
        _ticker = quotes;
        _unread = unread;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  List<Category> _categories(HomeData d) {
    final seen = <String>{};
    final out = <Category>[];
    for (final s in d.sections) {
      if (s.category.slug.isNotEmpty && seen.add(s.category.slug)) out.add(s.category);
    }
    for (final a in d.latest) {
      if (a.category.slug.isNotEmpty && seen.add(a.category.slug)) out.add(a.category);
    }
    return out;
  }

  List<ArticleCard> _feed(HomeData d, List<Category> cats) {
    if (_tab == 0) return d.latest;
    if (_tab == 1) {
      final l = [...d.latest];
      l.sort((a, b) => (b.publishedAt ?? DateTime(0)).compareTo(a.publishedAt ?? DateTime(0)));
      return l;
    }
    final cat = cats[_tab - 2];
    final fromSection = d.sections.where((s) => s.category.slug == cat.slug).expand((s) => s.articles).toList();
    final fromLatest = d.latest.where((a) => a.category.slug == cat.slug);
    final seen = <String>{};
    return [...fromSection, ...fromLatest].where((a) => seen.add(a.slug)).toList();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Scaffold(body: ObLoading());
    if (_error != null && _data == null) {
      return Scaffold(
        body: ObErrorView(
          message: _error is ApiException ? (_error as ApiException).message : 'Gagal memuat beranda',
          onRetry: _load,
        ),
      );
    }
    final data = _data!;
    final cats = _categories(data);
    final heroes = <ArticleCard>[
      if (data.topStory != null) data.topStory!,
      ...data.latest.where((a) => a.slug != data.topStory?.slug && (a.coverUrl ?? '').isNotEmpty).take(3),
    ];
    final feed = _feed(data, cats).where((a) => _tab > 0 || !heroes.any((h) => h.slug == a.slug)).toList();

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: ObColors.brand,
          onRefresh: _load,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              // —— header
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                  child: Row(
                    children: [
                      const Expanded(child: Align(alignment: Alignment.centerLeft, child: ObWordmark())),
                      ObCircleButton(
                        icon: Icons.calendar_month_outlined,
                        tooltip: 'Kalender ekonomi',
                        onTap: () => context.push('/kalender'),
                      ),
                      const SizedBox(width: 10),
                      ObCircleButton(
                        icon: Icons.notifications_none_rounded,
                        tooltip: 'Notifikasi',
                        badge: _unread,
                        onTap: () => context.push('/notifikasi'),
                      ),
                    ],
                  ),
                ),
              ),
              // —— ticker LIVE
              SliverToBoxAdapter(
                child: ObLiveTicker(items: _ticker, onTap: (s) => context.push('/market/$s')),
              ),
              // —— story
              SliverToBoxAdapter(
                child: SizedBox(
                  height: 124,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                    children: [
                      ObStoryCircle(label: 'Live', icon: Icons.podcasts, live: true, onTap: () => context.push('/live')),
                      ObStoryCircle(label: 'Short', icon: Icons.play_arrow_rounded, onTap: () => context.push('/short')),
                      ObStoryCircle(label: 'Saham AS', icon: Icons.candlestick_chart_outlined, onTap: () => context.go('/market')),
                      ObStoryCircle(
                        label: 'Crypto',
                        icon: Icons.currency_bitcoin,
                        colors: const [Color(0xFFF59E0B), Color(0xFFFBBF24)],
                        onTap: () => context.push('/market/BTCUSD'),
                      ),
                      ObStoryCircle(
                        label: 'Emas',
                        icon: Icons.diamond_outlined,
                        colors: const [Color(0xFFD97706), Color(0xFFFCD34D)],
                        onTap: () => context.push('/market/XAUUSD'),
                      ),
                      ObStoryCircle(
                        label: 'Aurora AI',
                        icon: Icons.auto_awesome,
                        colors: const [Color(0xFF7C3AED), Color(0xFFA78BFA)],
                        onTap: () => context.push('/ai'),
                      ),
                    ],
                  ),
                ),
              ),
              // —— pil kategori
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.only(top: 12, bottom: 16),
                  child: ObPillTabs(
                    labels: ['Untuk kamu', 'Terkini', ...cats.map((c) => c.name)],
                    index: _tab,
                    onChanged: (i) => setState(() => _tab = i),
                  ),
                ),
              ),
              // —— Top Story (bergeser)
              if (_tab == 0 && heroes.isNotEmpty)
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      SizedBox(
                        height: 400,
                        child: PageView.builder(
                          controller: _heroCtrl,
                          itemCount: heroes.length,
                          onPageChanged: (i) => setState(() => _hero = i),
                          itemBuilder: (_, i) => Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 20),
                            child: _HeroCard(
                              article: heroes[i],
                              top: i == 0 && data.topStory != null,
                              onTap: () => context.push('/berita/${heroes[i].slug}'),
                            ),
                          ),
                        ),
                      ),
                      if (heroes.length > 1)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: List.generate(heroes.length, (i) {
                              final on = i == _hero;
                              return AnimatedContainer(
                                duration: const Duration(milliseconds: 200),
                                margin: const EdgeInsets.symmetric(horizontal: 3),
                                width: on ? 20 : 6,
                                height: 6,
                                decoration: BoxDecoration(
                                  color: on ? ObColors.brand : ObColors.border,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                              );
                            }),
                          ),
                        ),
                    ],
                  ),
                ),
              // —— daftar berita
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 24, 20, 12),
                  child: Text(
                    _tab == 0 ? 'Terbaru' : (_tab == 1 ? 'Terkini' : cats[_tab - 2].name),
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              if (feed.isEmpty)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                    child: Text('Belum ada berita di kategori ini.', style: TextStyle(color: ObColors.textSecondary)),
                  ),
                )
              else
                SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, i) {
                      final a = feed[i];
                      return _NewsRow(article: a, onTap: () => context.push('/berita/${a.slug}'));
                    },
                    childCount: feed.length.clamp(0, 12),
                  ),
                ),
              if (_tab == 0 && data.mostRead.isNotEmpty) ...[
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(20, 24, 20, 8),
                    child: Text('Terpopuler', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                  ),
                ),
                SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, i) {
                      final a = data.mostRead[i];
                      return InkWell(
                        onTap: () => context.push('/berita/${a.slug}'),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SizedBox(
                                width: 34,
                                child: Text(
                                  '${i + 1}',
                                  style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: ObColors.brand, height: 1),
                                ),
                              ),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      a.title,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.3),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(a.category.name, style: const TextStyle(fontSize: 12, color: ObColors.textSecondary)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                    childCount: data.mostRead.length.clamp(0, 5),
                  ),
                ),
              ],
              const SliverToBoxAdapter(child: SizedBox(height: 32)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Kartu Top Story: gambar penuh, gradasi gelap, label, judul putih tebal, penulis.
class _HeroCard extends StatelessWidget {
  const _HeroCard({required this.article, required this.top, required this.onTap});

  final ArticleCard article;
  final bool top;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final cover = article.coverUrl ?? '';
    final meta = <String>[
      if (article.authorName.isNotEmpty) article.authorName,
      if (article.publishedAt != null) formatRelative(article.publishedAt!),
      if (article.readingMinutes > 0) '${article.readingMinutes} mnt baca',
    ].join(' · ');
    return GestureDetector(
      onTap: onTap,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(28),
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (cover.isNotEmpty)
              CachedNetworkImage(
                imageUrl: cover,
                fit: BoxFit.cover,
                errorWidget: (_, __, ___) => const ColoredBox(color: Color(0xFF1E293B)),
              )
            else
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [Color(0xFF1E40AF), Color(0xFF2F74EB)]),
                ),
              ),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  stops: [0.25, 1],
                  colors: [Color(0x00000000), Color(0xE6000000)],
                ),
              ),
            ),
            Positioned(
              left: 16,
              right: 16,
              top: 16,
              child: Row(
                children: [
                  if (top || article.isBreaking)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: article.isBreaking ? const Color(0xFFEF4444) : ObColors.brand,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.bolt, size: 14, color: ObColors.white),
                          const SizedBox(width: 4),
                          Text(
                            article.isBreaking ? 'BREAKING' : 'TOP STORY',
                            style: const TextStyle(color: ObColors.white, fontSize: 12, fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                  const Spacer(),
                  if (article.viewCount > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: const Color(0x99000000), borderRadius: BorderRadius.circular(999)),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.visibility_outlined, size: 14, color: ObColors.white),
                          const SizedBox(width: 4),
                          Text(
                            '${_compact(article.viewCount)} membaca',
                            style: const TextStyle(color: ObColors.white, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            Positioned(
              left: 18,
              right: 18,
              bottom: 18,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (article.category.name.isNotEmpty)
                    Text(
                      article.category.name.toUpperCase(),
                      style: const TextStyle(color: Color(0xFF93C5FD), fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6),
                    ),
                  const SizedBox(height: 6),
                  Text(
                    article.title,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: ObColors.white, fontSize: 23, fontWeight: FontWeight.w700, height: 1.25),
                  ),
                  if (meta.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text(meta, style: const TextStyle(color: Color(0xFFE2E8F0), fontSize: 13)),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  static String _compact(int n) {
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1).replaceAll('.', ',')} jt';
    if (n >= 1000) return '${(n / 1000).toStringAsFixed(1).replaceAll('.', ',')} rb';
    return '$n';
  }
}

/// Baris berita: teks kiri, gambar persegi kanan (pola daftar app web).
class _NewsRow extends StatelessWidget {
  const _NewsRow({required this.article, required this.onTap});

  final ArticleCard article;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final cover = article.coverUrl ?? '';
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: ObColors.border))),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    article.category.name.toUpperCase(),
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: ObColors.brand, letterSpacing: 0.5),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    article.title,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, height: 1.3),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    [
                      if (article.publishedAt != null) formatRelative(article.publishedAt!),
                      if (article.readingMinutes > 0) '${article.readingMinutes} mnt baca',
                      if (article.isPremium) 'Plus',
                    ].join(' · '),
                    style: const TextStyle(fontSize: 12, color: ObColors.textSecondary),
                  ),
                ],
              ),
            ),
            if (cover.isNotEmpty) ...[
              const SizedBox(width: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: CachedNetworkImage(
                  imageUrl: cover,
                  width: 96,
                  height: 96,
                  fit: BoxFit.cover,
                  errorWidget: (_, __, ___) => const SizedBox(width: 96, height: 96),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
