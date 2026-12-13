/**
 * Bahasa Inggris (beta) untuk antarmuka: menu, tombol, judul bagian, pengaturan, akun, pasar.
 * Isi berita & data dari redaksi tetap dalam bahasa aslinya. Kunci = teks persis pada simpul teks.
 */
export const EN: Record<string, string> = {
  // Navigasi & kategori
  Beranda: "Home", Market: "Markets", Kategori: "Categories", Cari: "Search", Watchlist: "Watchlist", Akun: "Account",
  Saham: "Stocks", "Saham AS": "US Stocks", Komoditas: "Commodities", Crypto: "Crypto", Forex: "Forex", Ekonomi: "Economy",
  Analisis: "Analysis", Kalender: "Calendar", "Kalender ekonomi": "Economic calendar", "Kalender Ekonomi": "Economic Calendar",
  Screener: "Screener", Plus: "Plus", "Ocean Short": "Ocean Shorts", Short: "Shorts", Live: "Live", LIVE: "LIVE", "LIVE MARKET": "LIVE MARKET",
  Topik: "Topics", "Topik populer:": "Popular topics:", "Semua kategori →": "All categories →", Penulis: "Author", Berita: "News",
  Notifikasi: "Notifications", Tersimpan: "Saved", "Price alert": "Price alerts", "Price Alert": "Price Alerts", Pengaturan: "Settings",
  Profil: "Profile", Keamanan: "Security", Keluar: "Sign out", Masuk: "Sign in", Daftar: "Sign up", Bantuan: "Help",
  "Pusat bantuan": "Help center", "Tentang kami": "About us", Redaksi: "Newsroom", Karier: "Careers", Kontak: "Contact",
  Perusahaan: "Company", "Pasang iklan": "Advertise", "Syarat & Ketentuan": "Terms & Conditions", "Kebijakan Privasi": "Privacy Policy",
  "Pedoman media siber": "Cyber media guidelines", Legal: "Legal", "Jurnal Trading": "Trading Journal", "Untuk kamu": "For you",
  // Tombol & aksi umum
  "Lihat semua": "See all", "Tonton lainnya": "Watch more", Selengkapnya: "Read more", selengkapnya: "more", sembunyikan: "less", "Baca juga": "Read also", Bagikan: "Share", "Salin tautan": "Copy link",
  Simpan: "Save", "Simpan perubahan": "Save changes", Batal: "Cancel", Selesai: "Done", Hapus: "Delete", Kembali: "Back",
  "Coba lagi": "Try again", Ikuti: "Follow", Mengikuti: "Following", Balas: "Reply", Laporkan: "Report", Kirim: "Send",
  "Muat lebih banyak": "Load more", "Lihat paket": "See plans", "Upgrade ke Plus": "Upgrade to Plus", Lainnya: "More", Semua: "All",
  Terbaru: "Latest", Teratas: "Top", Populer: "Popular", "Paling banyak dibaca": "Most read", Komentar: "Comments", Reaksi: "Reactions",
  "Tulis komentar": "Write a comment", "Tulis komentar…": "Write a comment…", Bersponsor: "Sponsored", IKLAN: "AD", Disematkan: "Pinned",
  "Aset terkait": "Related assets", "Topik serupa": "Similar topics", "Berita terkait": "Related news",
  "Bagaimana pandanganmu terhadap berita ini?": "What's your take on this story?", Bullish: "Bullish", Bearish: "Bearish",
  Informatif: "Informative", Favorit: "Favorite", "Ukuran teks": "Text size", Kecil: "Small", Sedang: "Medium", Besar: "Large",
  "Sangat besar": "Extra large", "Atur ukuran huruf artikel agar nyaman dibaca.": "Adjust the article text size for comfortable reading.",
  "Simpan artikel untuk dibaca nanti": "Save articles to read later", "Agenda ekonomi": "Economic agenda", "Breaking news": "Breaking news",
  // Pasar
  "Top gainer": "Top gainers", "Top loser": "Top losers", Teraktif: "Most active", Harga: "Price", HARGA: "PRICE", Nilai: "Value",
  "Kap. pasar": "Market cap", Volume: "Volume", "Rata-rata vol (30H)": "Avg vol (30D)", Tutup: "Close", Buka: "Open", buka: "open",
  Tertinggi: "High", Terendah: "Low", "hari ini": "today", "HARI INI": "TODAY", "Lihat grafik lengkap →": "View full chart →",
  "Tambah ke watchlist": "Add to watchlist", Aset: "Assets", Frekuensi: "Frequency", Tinggi: "High", Netral: "Neutral",
  "Berita dari watchlist kamu": "News from your watchlist", Valas: "FX", Makro: "Macro", Edukasi: "Education",
  // Akun & pengaturan
  "Akun saya": "My account", "Kelola profil, langganan, dan preferensi": "Manage profile, subscription, and preferences",
  "Data diri": "Personal details", "Nama lengkap": "Full name", "Nama tampilan": "Display name", Email: "Email", "Nomor HP": "Phone number",
  "Ubah foto": "Change photo", "Hapus foto": "Remove photo", "Lihat Profil": "View profile", "Edit profil": "Edit profile",
  Preferensi: "Preferences", "Ringkasan pagi": "Morning briefing", "Rilis data berdampak tinggi": "High-impact data releases",
  "Promo & penawaran": "Promos & offers", "Notifikasi & newsletter": "Notifications & newsletter", Langganan: "Subscription",
  "Paket kamu: Gratis": "Your plan: Free", "Paket kamu: Ocean Pedia Plus": "Your plan: Ocean Pedia Plus",
  "Aktivitas Akun": "Account activity", "Artikel Tersimpan": "Saved articles", "Topik yang Diikuti": "Followed topics",
  "Topik diikuti": "Followed topics", "Kenali minat pasarmu": "Tell us your market interests",
  "Tampilan & Bacaan": "Display & reading", "Bahasa & Wilayah": "Language & region", "Privasi & Keamanan": "Privacy & security",
  Aplikasi: "App", "Riwayat Masuk": "Sign-in history", "Riwayat masuk": "Sign-in history", "Bantuan dan Layanan": "Help & support",
  "Syarat & Disclaimer": "Terms & disclaimer", "Ulas Aplikasi": "Send feedback", "Kirim masukan untuk tim OceanBird": "Send feedback to the OceanBird team",
  Tampilan: "Display", "Mode tampilan": "Display mode", Terang: "Light", Gelap: "Dark", "Ikuti sistem": "Follow system",
  "Ukuran huruf artikel": "Article text size", "Kurangi animasi": "Reduce motion", "Matikan efek gerak & kedip harga": "Turn off motion & price flashes",
  "Putar video otomatis": "Autoplay videos", "Hanya saat terhubung Wi-Fi": "Only on Wi-Fi", "Berita besar yang menggerakkan pasar": "Major market-moving news",
  "Saat harga aset di watchlist mencapai target": "When a watchlist asset hits your target", "Topik yang diikuti": "Followed topics",
  "Balasan komentar": "Comment replies", "Jam tenang": "Quiet hours", Bahasa: "Language", "Zona waktu": "Time zone", "Format angka": "Number format",
  "Ubah kata sandi": "Change password", "Verifikasi 2 langkah": "2-step verification", "Privasi & data": "Privacy & data",
  "Unduh data, hapus akun": "Download data, delete account", Penyimpanan: "Storage", "Hapus cache": "Clear cache", Nonaktif: "Off",
  "Notifikasi biasa dibisukan; breaking news tetap masuk.": "Regular notifications are muted; breaking news still comes through.",
  "Kata sandi lama": "Current password", "Kata sandi baru": "New password", "Ulangi kata sandi baru": "Repeat new password",
  "Simpan kata sandi": "Save password", "Aktif lewat email": "On via email", "Aplikasi autentikator": "Authenticator app",
  "Perangkat ini": "This device", "Hapus cache?": "Clear cache?", "Kata sandi": "Password", "Lupa kata sandi?": "Forgot password?",
  "Sudah punya akun?": "Already have an account?", "Email atau nomor HP": "Email or phone number", atau: "or",
  // Plus & pembayaran
  "Ocean Pedia Plus": "Ocean Pedia Plus", "Tanpa iklan": "No ads", "Tanpa batas": "Unlimited", Paket: "Plan", Pembayaran: "Payment",
  "Masa aktif": "Active period", Metode: "Method", "No. invoice": "Invoice no.", Artikel: "Articles",
  // Kalender
  JAM: "HRS", MENIT: "MIN", DETIK: "SEC", Kemarin: "Yesterday", "Hari ini": "Today", Besok: "Tomorrow",
};

const CAT: Record<string, string> = { Saham: "Stocks", Komoditas: "Commodities", Ekonomi: "Economy", Analisis: "Analysis", Kebijakan: "Policy", Emiten: "Issuers", Crypto: "Crypto", Forex: "Forex", Makro: "Macro", Valas: "FX" };
const MONTHS: Record<string, string> = { Jan: "Jan", Feb: "Feb", Mar: "Mar", Apr: "Apr", Mei: "May", Jun: "Jun", Jul: "Jul", Agu: "Aug", Agt: "Aug", Sep: "Sep", Okt: "Oct", Nov: "Nov", Des: "Dec" };
const MONTHS_LONG: Record<string, string> = { Januari: "January", Februari: "February", Maret: "March", April: "April", Mei: "May", Juni: "June", Juli: "July", Agustus: "August", September: "September", Oktober: "October", November: "November", Desember: "December" };
const DAYS: Record<string, string> = { Senin: "Monday", Selasa: "Tuesday", Rabu: "Wednesday", Kamis: "Thursday", Jumat: "Friday", Sabtu: "Saturday", Minggu: "Sunday" };

/** Pola waktu relatif, tanggal, dan satuan yang sering muncul di dalam teks. */
export function enPhrases(t: string): string {
  return t
    .replace(/\b(\d+) (?:jam|j) lalu\b/g, (_m, n: string) => `${n}h ago`)
    .replace(/\b(\d+) (?:menit|mnt) lalu\b/g, (_m, n: string) => `${n}m ago`)
    .replace(/\b(\d+) hari lalu\b/g, (_m, n: string) => `${n}d ago`)
    .replace(/\b(\d+) minggu lalu\b/g, (_m, n: string) => `${n}w ago`)
    .replace(/\bbaru saja\b/g, "just now")
    .replace(/\b(\d+) (?:menit|mnt) baca\b/g, (_m, n: string) => `${n} min read`)
    .replace(/\b(\d+) (?:detik) baca\b/g, (_m, n: string) => `${n} sec read`)
    .replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Agt|Sep|Okt|Nov|Des)\b/g, (_m, d: string, mo: string) => `${d} ${MONTHS[mo]}`)
    .replace(/\b(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\b/g, (m) => MONTHS_LONG[m] ?? m)
    .replace(/\b(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu)\b/g, (m) => DAYS[m] ?? m)
    .replace(/^(Saham|Komoditas|Ekonomi|Analisis|Kebijakan|Emiten|Crypto|Forex|Makro|Valas)( · )/, (_m, c: string, sep: string) => `${CAT[c] ?? c}${sep}`)
    .replace(/(\d)\s?rb\b/g, "$1K")
    .replace(/(\d)\s?jt\b/g, "$1M")
    .replace(/\bSetiap hari\b/g, "Every day")
    .replace(/\bperangkat aktif\b/g, "active devices")
    .replace(/\baset dipantau\b/g, "assets tracked")
    .replace(/\balert harga aktif\b/g, "active price alerts")
    .replace(/\bterpicu\b/g, "triggered")
    .replace(/\bpengikut\b/g, "followers")
    .replace(/\bartikel\b/g, "articles")
    .replace(/\bKemarin\b/g, "Yesterday");
}
