import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../core/api_exception.dart';
import '../../core/theme.dart';
import '../../data/api_repository.dart';
import '../../data/models/models.dart';
import '../../widgets/ob_widgets.dart';

/// Profil penulis — mengikuti board app-18 (mode app web): foto/inisial, nama, jabatan,
/// bio, statistik, lalu daftar artikel penulis. Data dari GET /v1/authors/{slug}.
class AuthorScreen extends StatefulWidget {
  const AuthorScreen({super.key, required this.slug});

  final String slug;

  @override
  State<AuthorScreen> createState() => _AuthorScreenState();
}

class _AuthorScreenState extends State<AuthorScreen> {
  AuthorProfile? _data;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final d = await context.read<ApiRepository>().author(widget.slug);
      if (!mounted) return;
      setState(() => _data = d);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e);
    }
  }

  String _initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    return parts.take(2).map((w) => w[0].toUpperCase()).join();
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    return Scaffold(
      appBar: const ObAppHeader(title: 'Penulis'),
      body: d == null
          ? (_error == null
              ? const ObLoading()
              : ObErrorView(
                  message: _error is ApiException ? (_error as ApiException).message : 'Profil penulis tidak ditemukan',
                  onRetry: _load,
                ))
          : RefreshIndicator(
              color: ObColors.brand,
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
                children: [
                  Row(
                    children: [
                      ClipOval(
                        child: SizedBox(
                          width: 72,
                          height: 72,
                          child: (d.avatarUrl ?? '').isNotEmpty
                              ? CachedNetworkImage(imageUrl: d.avatarUrl!, fit: BoxFit.cover)
                              : Container(
                                  color: const Color(0xFFF2D6B8),
                                  alignment: Alignment.center,
                                  child: Text(
                                    _initials(d.name),
                                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: Color(0xFF7C4A1E)),
                                  ),
                                ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Flexible(
                                  child: Text(d.name, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
                                ),
                                if (d.verified) ...[
                                  const SizedBox(width: 6),
                                  const Icon(Icons.verified, size: 20, color: ObColors.brand),
                                ],
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              d.title.isEmpty ? 'Redaksi OceanBird' : d.title,
                              style: const TextStyle(fontSize: 14, color: ObColors.textSecondary),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    d.bio.isEmpty ? '${d.name} menulis untuk redaksi OceanBird.' : d.bio,
                    style: const TextStyle(fontSize: 15, height: 1.5),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      _stat(d.articles.length >= 20 ? '20+' : '${d.articles.length}', 'Artikel'),
                      const SizedBox(width: 10),
                      _stat('${d.articles.map((a) => a.category.slug).toSet().length}', 'Kategori'),
                      const SizedBox(width: 10),
                      _stat(d.verified ? '✓' : '—', d.verified ? 'Terverifikasi' : 'Kontributor'),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: ObColors.surface, borderRadius: BorderRadius.circular(14)),
                    child: const Text(
                      'Tulisan penulis bukan rekomendasi investasi. Lakukan riset sendiri sebelum mengambil keputusan.',
                      style: TextStyle(fontSize: 12, color: ObColors.textSecondary),
                    ),
                  ),
                  const SizedBox(height: 24),
                  const Text('Artikel', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 12),
                  if (d.articles.isEmpty)
                    const Text('Belum ada artikel dari penulis ini.', style: TextStyle(color: ObColors.textSecondary))
                  else
                    ...d.articles.map(
                      (a) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: ArticleCardTile(article: a, onTap: () => context.push('/berita/${a.slug}')),
                      ),
                    ),
                ],
              ),
            ),
    );
  }

  Widget _stat(String v, String k) => Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            border: Border.all(color: ObColors.border),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            children: [
              Text(v, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text(k, style: const TextStyle(fontSize: 12, color: ObColors.textSecondary)),
            ],
          ),
        ),
      );
}
