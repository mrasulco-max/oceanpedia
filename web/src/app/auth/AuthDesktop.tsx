"use client";

/**
 * Halaman akun berlayout terbelah (desktop): panel biru bergelombang di kiri, formulir di kanan.
 * Tanpa header & footer situs. Langkah dipisah per halaman:
 *   /masuk               email + kata sandi
 *   /masuk/verifikasi    kode OTP email (atau kode aplikasi autentikator) setelah kata sandi benar
 *   /lupa-sandi          email untuk menerima kode
 *   /lupa-sandi/kode     kode OTP + kata sandi baru
 * Di layar sempit panel kiri disembunyikan sehingga tetap nyaman di ponsel.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type AuthStep = "login" | "admin" | "register" | "otp" | "forgot" | "reset";

type Problem = { title?: string; detail?: string; type?: string; errors?: Record<string, string>; user?: { is_staff?: boolean } };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PW_OK = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /[0-9]/.test(p) && /[A-Z]/.test(p);
const BLUE = "#2F74EB";

async function post(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Problem; headers: Headers }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Problem;
    return { ok: res.ok, status: res.status, data, headers: res.headers };
  } catch {
    return { ok: false, status: 0, data: { detail: "Koneksi bermasalah. Coba lagi." }, headers: new Headers() };
  }
}
const problem = (p: Problem, fb: string) => (p.errors && Object.values(p.errors)[0]) || p.detail || p.title || fb;
const safe = (n?: string) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");
const mask = (e: string) => {
  const [u = "", d = ""] = e.split("@");
  return u.length <= 2 ? `${u[0] ?? ""}***@${d}` : `${u.slice(0, 2)}${"*".repeat(Math.min(6, u.length - 2))}@${d}`;
};
const store = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k) ?? "";
    } catch {
      return "";
    }
  },
  set: (k: string, v: string) => {
    try {
      if (v) sessionStorage.setItem(k, v);
      else sessionStorage.removeItem(k);
    } catch {
      /* penyimpanan diblokir */
    }
  },
};

export default function AuthDesktop({ step, search }: { step: AuthStep; search: Record<string, string> }) {
  return (
    <div className="ob-auth">
      <style>{CSS}</style>
      <BrandPanel />
      <main className="ob-auth-main">
        <div className="ob-auth-box">
          {step === "login" && <LoginForm next={safe(search.next)} />}
          {step === "admin" && <LoginForm admin next={safe(search.next).startsWith("/admin") ? safe(search.next) : "/admin"} />}
          {step === "register" && <RegisterForm next={safe(search.next)} />}
          {step === "otp" && <OtpForm email={search.email ?? ""} next={safe(search.next)} totp={search.m === "totp"} signup={search.mode === "signup"} />}
          {step === "forgot" && <ForgotForm initial={search.email ?? ""} next={safe(search.next)} />}
          {step === "reset" && <ResetForm email={search.email ?? ""} next={safe(search.next)} />}
        </div>
      </main>
    </div>
  );
}

// ------------------------------------------------------------------ panel kiri
function BrandPanel() {
  return (
    <aside className="ob-auth-brand" aria-hidden="false">
      <svg className="ob-auth-waves" viewBox="0 0 720 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="obw-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#03061A" />
            <stop offset=".55" stopColor="#060E3A" />
            <stop offset="1" stopColor="#0A1A6B" />
          </linearGradient>
          <linearGradient id="obw-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1D4DFF" stopOpacity=".55" />
            <stop offset=".6" stopColor="#0B1F8F" stopOpacity=".35" />
            <stop offset="1" stopColor="#030824" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="obw-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3B6BFF" stopOpacity="0" />
            <stop offset=".35" stopColor="#4F7DFF" />
            <stop offset=".8" stopColor="#2448FF" />
            <stop offset="1" stopColor="#2448FF" stopOpacity=".2" />
          </linearGradient>
          <filter id="obw-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="obw-soft" x="-60%" y="-80%" width="220%" height="260%">
            <feGaussianBlur stdDeviation="40" />
          </filter>
        </defs>
        <rect width="720" height="900" fill="url(#obw-bg)" />
        <ellipse cx="430" cy="560" rx="260" ry="120" fill="#1F4BFF" opacity=".35" filter="url(#obw-soft)" />
        <path d="M-40 640 C 120 520, 260 470, 400 520 S 650 640, 780 560 L 780 900 L -40 900 Z" fill="url(#obw-fill)" />
        <g fill="none" filter="url(#obw-glow)" strokeLinecap="round">
          <path d="M-40 650 C 120 520, 260 470, 400 520 S 650 640, 780 560" stroke="url(#obw-line)" strokeWidth="2.4" />
          <path d="M-40 360 C 80 300, 210 250, 330 300 S 520 470, 760 330" stroke="url(#obw-line)" strokeWidth="1.4" opacity=".85" />
          <path d="M120 900 C 170 760, 220 640, 330 600 S 560 560, 760 470" stroke="url(#obw-line)" strokeWidth="1.6" opacity=".8" />
          <path d="M260 900 C 300 800, 380 720, 500 690 S 680 660, 780 600" stroke="#2D5BFF" strokeWidth="1.2" opacity=".6" />
          <path d="M-40 470 C 60 430, 140 420, 220 440" stroke="#4F7DFF" strokeWidth="1.2" opacity=".55" />
        </g>
        <text x="-20" y="610" fontFamily="Roboto, Arial, sans-serif" fontWeight="900" fontSize="230" fill="#FFFFFF" opacity=".04" letterSpacing="-8">
          OceanPedia
        </text>
      </svg>
      <div className="ob-auth-brand-inner">
        <Link href="/" className="ob-auth-logo" aria-label="OceanPedia — beranda">
          OceanPedia
        </Link>
        <div>
          <h1>Platform berita & data pasar untuk investor Indonesia.</h1>
          <p>Pilihan tepercaya untuk memantau saham AS, forex, komoditas, dan crypto secara real-time.</p>
        </div>
        <span className="ob-auth-spacer" />
        <small>Copyright © {new Date().getFullYear()} PT Nusantara Entertainment Asia. Hak cipta dilindungi.</small>
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ elemen formulir
function Head({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <header className="ob-auth-head">
      <h2>{title}</h2>
      <p>{sub}</p>
    </header>
  );
}
function Field({ label, children, aside }: { label: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <label className="ob-auth-field">
      <span className="ob-auth-label">
        {label}
        {aside}
      </span>
      {children}
    </label>
  );
}
function Msg({ text, ok }: { text: string; ok?: boolean }) {
  if (!text) return null;
  return (
    <p role={ok ? "status" : "alert"} className={ok ? "ob-auth-msg ok" : "ob-auth-msg"}>
      {text}
    </p>
  );
}
function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button type="submit" className="ob-auth-submit" disabled={busy} aria-busy={busy || undefined}>
      {busy ? "Memproses…" : children}
    </button>
  );
}
function PasswordInput({ value, onChange, autoComplete, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; autoComplete: string; placeholder: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <span className="ob-auth-pw">
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} autoFocus={autoFocus} required />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}>
        {show ? "Sembunyikan" : "Tampilkan"}
      </button>
    </span>
  );
}

/** Enam kotak kode (huruf & angka), mendukung tempel & isi otomatis. */
function CodeBoxes({ value, onChange, onComplete }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (raw: string, at: number) => {
    const clean = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const arr = value.padEnd(6, " ").split("");
    if (clean.length > 1) {
      [...clean.slice(0, 6 - at)].forEach((ch, k) => (arr[at + k] = ch));
      const v = arr.join("").replace(/\s+$/, "");
      onChange(v.replace(/ /g, ""));
      refs.current[Math.min(5, at + clean.length)]?.focus();
      if (v.replace(/ /g, "").length === 6) onComplete?.(v.replace(/ /g, ""));
      return;
    }
    arr[at] = clean || " ";
    const v = arr.join("").replace(/ /g, "");
    onChange(v);
    if (clean) refs.current[at + 1]?.focus();
    if (v.length === 6) onComplete?.(v);
  };
  return (
    <div className="ob-auth-code" role="group" aria-label="Kode verifikasi 6 karakter">
      {Array.from({ length: 6 }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={value[i] ?? ""}
          inputMode="text"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoCapitalize="characters"
          maxLength={i === 0 ? 6 : 1}
          aria-label={`Karakter ${i + 1}`}
          autoFocus={i === 0}
          onChange={(e) => set(e.target.value, i)}
          onPaste={(e) => {
            e.preventDefault();
            set(e.clipboardData.getData("text"), i);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !value[i] && i > 0) refs.current[i - 1]?.focus();
          }}
        />
      ))}
    </div>
  );
}

function useResend(email: string, enabled = true) {
  const [left, setLeft] = useState(enabled ? 45 : 0);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  const resend = async (): Promise<string> => {
    if (!EMAIL_RE.test(email)) return "Email tidak valid. Mulai lagi dari halaman sebelumnya.";
    const r = await post("/api/auth/otp", { email });
    if (!r.ok) return problem(r.data, "Gagal mengirim kode.");
    setLeft(45);
    return "";
  };
  return { left, resend };
}

// ------------------------------------------------------------------ 1. masuk
function LoginForm({ next, admin = false }: { next: string; admin?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!EMAIL_RE.test(em)) return setMsg("Format email tidak valid.");
    if (!pw) return setMsg("Isi kata sandi.");
    setBusy(true);
    setMsg("");
    const r = await post("/api/auth/login", { email: em, password: pw });
    if (r.ok) {
      // Panel admin: akses ditentukan izin peran di database (RBAC).
      if (admin && !r.data.user?.is_staff) {
        await post("/api/auth/logout", {});
        setBusy(false);
        return setMsg("Akun ini tidak punya akses ke panel admin.");
      }
      router.push(next);
      router.refresh();
      return;
    }
    setBusy(false);
    const er = r.data.errors ?? {};
    if (r.status === 403 && r.data.type?.includes("two-factor-required")) {
      store.set("ob_2fa", er.challenge ?? "");
      const q = new URLSearchParams({ email: er.email ?? em, next });
      if (er.method === "totp") q.set("m", "totp");
      router.push(`/masuk/verifikasi?${q}`);
      return;
    }
    if (r.status === 403 && r.data.type?.includes("verification-required")) {
      store.set("ob_2fa", "");
      router.push(`/masuk/verifikasi?${new URLSearchParams({ email: er.email ?? em, next, mode: "signup" })}`);
      return;
    }
    setMsg(problem(r.data, "Gagal masuk. Coba lagi."));
  };

  return (
    <form onSubmit={submit} noValidate>
      <Head title={admin ? "Masuk ke admin" : "Selamat datang kembali!"} sub={admin ? "Gunakan email kerja redaksi untuk melanjutkan" : "Masuk ke akunmu untuk melanjutkan"} />
      <button type="button" className="ob-auth-google" onClick={() => setMsg("Masuk dengan Google belum tersedia. Gunakan email & kata sandi.")}>
        <GoogleIcon />
        {admin ? "Lanjutkan dengan Google Workspace" : "Lanjutkan dengan Google"}
      </button>
      <div className="ob-auth-or">
        <span>atau</span>
      </div>
      <Field label={admin ? "Email kerja" : "Alamat email"}>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={admin ? "nama@oceanbird.id" : "email kamu"} autoFocus required />
      </Field>
      <Field
        label="Kata sandi"
        aside={
          <Link href={`/lupa-sandi?${new URLSearchParams({ ...(EMAIL_RE.test(email.trim()) ? { email: email.trim().toLowerCase() } : {}), ...(admin ? { next: "/admin" } : {}) })}`} className="ob-auth-link">
            Lupa kata sandi?
          </Link>
        }
      >
        <PasswordInput value={pw} onChange={setPw} autoComplete="current-password" placeholder="kata sandi kamu" />
      </Field>
      <Msg text={msg} />
      <Submit busy={busy}>Masuk</Submit>
      {admin ? (
        <p className="ob-auth-foot">Belum punya akses? Minta undangan ke Super Admin.</p>
      ) : (
        <p className="ob-auth-foot">
          Belum punya akun? <Link href={`/daftar${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>Daftar</Link>
        </p>
      )}
    </form>
  );
}

// ------------------------------------------------------------------ 2. kode OTP setelah kata sandi
function OtpForm({ email, next, totp, signup }: { email: string; next: string; totp: boolean; signup: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; ok?: boolean }>({ t: "" });
  const { left, resend } = useResend(email, !totp);
  const challenge = useMemo(() => (typeof window === "undefined" ? "" : store.get("ob_2fa")), []);

  useEffect(() => {
    // Tanpa challenge (bukan dari langkah kata sandi) → kembali ke halaman masuk, kecuali konfirmasi akun baru.
    const login = next.startsWith("/admin") ? "/admin/masuk" : "/masuk";
    if (!signup && !store.get("ob_2fa")) router.replace(`${login}${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`);
    if (!email) router.replace("/masuk");
  }, [signup, email, next, router]);

  const verify = async (c = code) => {
    if (busy) return;
    if (c.length !== 6) return setMsg({ t: "Masukkan 6 karakter kode." });
    setBusy(true);
    setMsg({ t: "" });
    const r = await post("/api/auth/verify", { email, code: c, challenge, remember });
    if (r.ok) {
      store.set("ob_2fa", "");
      router.push(next.startsWith("/admin") && !r.data.user?.is_staff ? "/" : next);
      router.refresh();
      return;
    }
    setBusy(false);
    setCode("");
    if (r.status === 403 && !signup) {
      store.set("ob_2fa", "");
      setMsg({ t: problem(r.data, "Verifikasi kedaluwarsa. Masuk lagi.") });
      window.setTimeout(() => router.replace(next.startsWith("/admin") ? "/admin/masuk" : "/masuk"), 1500);
      return;
    }
    setMsg({ t: problem(r.data, "Kode salah atau kedaluwarsa.") });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
      noValidate
    >
      <Head
        title={totp ? "Kode autentikator" : "Masukkan kode verifikasi"}
        sub={
          totp ? (
            "Buka aplikasi autentikator lalu masukkan 6 digit kodenya."
          ) : (
            <>
              Kami mengirim kode 6 karakter ke <strong>{mask(email)}</strong>. Periksa juga folder spam.
            </>
          )
        }
      />
      <CodeBoxes value={code} onChange={setCode} onComplete={(v) => void verify(v)} />
      {!signup && (
        <label className="ob-auth-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Percayai perangkat ini selama 30 hari
        </label>
      )}
      <Msg text={msg.t} ok={msg.ok} />
      <Submit busy={busy}>{signup ? "Konfirmasi akun" : "Verifikasi & masuk"}</Submit>
      {!totp && (
        <p className="ob-auth-foot">
          {left > 0 ? (
            <>Kirim ulang kode dalam 00:{String(left).padStart(2, "0")}</>
          ) : (
            <button
              type="button"
              className="ob-auth-linkbtn"
              onClick={async () => {
                const err = await resend();
                setMsg(err ? { t: err } : { t: "Kode baru dikirim ke email kamu.", ok: true });
              }}
            >
              Kirim ulang kode
            </button>
          )}
        </p>
      )}
      <p className="ob-auth-foot">
        <Link href={next.startsWith("/admin") ? "/admin/masuk" : "/masuk"}>← Kembali ke halaman masuk</Link>
      </p>
    </form>
  );
}

// ------------------------------------------------------------------ 3. lupa kata sandi: email
function ForgotForm({ initial, next }: { initial: string; next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!EMAIL_RE.test(em)) return setMsg("Format email tidak valid.");
    setBusy(true);
    setMsg("");
    const r = await post("/api/auth/otp", { email: em });
    setBusy(false);
    if (!r.ok) return setMsg(problem(r.data, "Gagal mengirim kode. Coba lagi."));
    router.push(`/lupa-sandi/kode?${new URLSearchParams({ email: em, ...(next !== "/" ? { next } : {}) })}`);
  };
  return (
    <form onSubmit={submit} noValidate>
      <Head title="Lupa kata sandi?" sub="Masukkan email akunmu. Kami kirim kode untuk mengatur ulang kata sandi." />
      <Field label="Alamat email">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="email kamu" autoFocus required />
      </Field>
      <Msg text={msg} />
      <Submit busy={busy}>Kirim kode</Submit>
      <p className="ob-auth-foot">
        Ingat kata sandimu? <Link href={next.startsWith("/admin") ? "/admin/masuk" : "/masuk"}>Masuk</Link>
      </p>
    </form>
  );
}

// ------------------------------------------------------------------ 4. lupa kata sandi: kode + sandi baru
function ResetForm({ email, next }: { email: string; next: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; ok?: boolean }>({ t: "" });
  const { left, resend } = useResend(email);

  useEffect(() => {
    if (!EMAIL_RE.test(email)) router.replace("/lupa-sandi");
  }, [email, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return setMsg({ t: "Masukkan 6 karakter kode dari email." });
    if (!PW_OK(pw)) return setMsg({ t: "Kata sandi min. 8 karakter, berisi huruf & angka, dan 1 huruf besar." });
    if (pw !== pw2) return setMsg({ t: "Ulangi kata sandi belum sama." });
    setBusy(true);
    setMsg({ t: "" });
    const r = await post("/api/auth/reset", { email, code, password: pw });
    if (r.ok) {
      router.push(next.startsWith("/admin") && !r.data.user?.is_staff ? "/" : next);
      router.refresh();
      return;
    }
    setBusy(false);
    setMsg({ t: problem(r.data, "Kode salah atau kedaluwarsa.") });
  };

  return (
    <form onSubmit={submit} noValidate>
      <Head
        title="Atur kata sandi baru"
        sub={
          <>
            Masukkan kode yang dikirim ke <strong>{mask(email)}</strong>, lalu buat kata sandi baru.
          </>
        }
      />
      <CodeBoxes value={code} onChange={setCode} />
      <Field label="Kata sandi baru">
        <PasswordInput value={pw} onChange={setPw} autoComplete="new-password" placeholder="min. 8 karakter" />
      </Field>
      <Field label="Ulangi kata sandi baru">
        <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" placeholder="ketik ulang kata sandi" />
      </Field>
      <p className={`ob-auth-hint${pw && PW_OK(pw) ? " ok" : ""}`}>Min. 8 karakter, huruf & angka, dan 1 huruf besar.</p>
      <Msg text={msg.t} ok={msg.ok} />
      <Submit busy={busy}>Simpan & masuk</Submit>
      <p className="ob-auth-foot">
        {left > 0 ? (
          <>Kirim ulang kode dalam 00:{String(left).padStart(2, "0")}</>
        ) : (
          <button
            type="button"
            className="ob-auth-linkbtn"
            onClick={async () => {
              const err = await resend();
              setMsg(err ? { t: err } : { t: "Kode baru dikirim ke email kamu.", ok: true });
            }}
          >
            Kirim ulang kode
          </button>
        )}
      </p>
      <p className="ob-auth-foot">
        <Link href={next.startsWith("/admin") ? "/admin/masuk" : "/masuk"}>← Kembali ke halaman masuk</Link>
      </p>
    </form>
  );
}

// ------------------------------------------------------------------ 5. daftar
function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (name.trim().length < 2) return setMsg("Isi nama lengkap.");
    if (!EMAIL_RE.test(em)) return setMsg("Format email tidak valid.");
    if (!PW_OK(pw)) return setMsg("Kata sandi min. 8 karakter, berisi huruf & angka, dan 1 huruf besar.");
    if (!terms) return setMsg("Setujui Syarat & Ketentuan terlebih dahulu.");
    setBusy(true);
    setMsg("");
    const r = await post("/api/auth/register", { full_name: name.trim(), email: em, phone: phone.trim(), password: pw });
    setBusy(false);
    if (r.status === 202 || r.ok) {
      store.set("ob_2fa", "");
      router.push(`/masuk/verifikasi?${new URLSearchParams({ email: em, next, mode: "signup" })}`);
      return;
    }
    setMsg(problem(r.data, r.status === 409 ? "Email sudah terdaftar. Silakan masuk." : "Gagal mendaftar. Coba lagi."));
  };
  return (
    <form onSubmit={submit} noValidate>
      <Head title="Buat akun OceanPedia" sub="Gratis. Pantau pasar & simpan berita favoritmu" />
      <button type="button" className="ob-auth-google" onClick={() => setMsg("Daftar dengan Google belum tersedia. Gunakan email.")}>
        <GoogleIcon />
        Daftar dengan Google
      </button>
      <div className="ob-auth-or">
        <span>atau</span>
      </div>
      <Field label="Nama lengkap">
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="nama kamu" autoFocus required />
      </Field>
      <Field label="Alamat email">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="email kamu" required />
      </Field>
      <Field label="Nomor WhatsApp (opsional)">
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="08xx xxxx xxxx" />
      </Field>
      <Field label="Kata sandi">
        <PasswordInput value={pw} onChange={setPw} autoComplete="new-password" placeholder="min. 8 karakter" />
      </Field>
      <p className={`ob-auth-hint${pw && PW_OK(pw) ? " ok" : ""}`}>Min. 8 karakter, huruf & angka, dan 1 huruf besar.</p>
      <label className="ob-auth-check">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <span>
          Saya setuju dengan <Link href="/legal">Syarat & Ketentuan</Link> dan Kebijakan Privasi
        </span>
      </label>
      <Msg text={msg} />
      <Submit busy={busy}>Daftar</Submit>
      <p className="ob-auth-foot">
        Sudah punya akun? <Link href={`/masuk${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>Masuk</Link>
      </p>
    </form>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const CSS = `
.ob-auth{position:fixed;inset:0;display:grid;grid-template-columns:1fr 1fr;font-family:Roboto,Arial,sans-serif;color:#0B0B0F;background:#F1F1F1;overflow:auto}
.ob-auth-brand{position:relative;overflow:hidden;background:#03061A;color:#FFFFFF;min-height:100%}
.ob-auth-waves{position:absolute;inset:0;width:100%;height:100%}
.ob-auth-brand-inner{position:relative;z-index:1;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:40px;padding:56px 64px 48px}
.ob-auth-logo{color:#FFFFFF;text-decoration:none;font-size:26px;font-weight:700;letter-spacing:-.4px}
.ob-auth-brand h1{margin:0 0 14px;font-size:clamp(26px,2.4vw,36px);line-height:1.22;font-weight:700;max-width:560px}
.ob-auth-brand p{margin:0;font-size:15px;line-height:1.5;color:#D6DEF5;max-width:520px}
.ob-auth-spacer{flex:1}
.ob-auth-brand small{font-size:14px;color:#E6EBFA}
.ob-auth-main{display:flex;align-items:center;justify-content:center;padding:48px 24px;min-height:100%;box-sizing:border-box}
.ob-auth-box{width:100%;max-width:380px}
.ob-auth-box form{display:flex;flex-direction:column;gap:14px}
.ob-auth-head{text-align:center;margin-bottom:10px}
.ob-auth-head h2{margin:0 0 6px;font-size:24px;font-weight:700}
.ob-auth-head p{margin:0;font-size:14px;line-height:1.5;color:#5F6B7D}
.ob-auth-google{display:flex;align-items:center;justify-content:center;gap:8px;height:42px;border-radius:8px;border:1px solid #E3E6EC;background:#FFFFFF;color:#0B0B0F;font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.ob-auth-google:hover{background:#FAFBFC}
.ob-auth-or{position:relative;text-align:center;font-size:12px;color:#8A94A6;margin:2px 0}
.ob-auth-or::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:1px solid #E1E4EA}
.ob-auth-or span{position:relative;padding:0 10px;background:#F1F1F1}
.ob-auth-field{display:flex;flex-direction:column;gap:6px}
.ob-auth-label{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;font-weight:500}
.ob-auth-field input,.ob-auth-pw input{width:100%;box-sizing:border-box;height:42px;padding:0 12px;border-radius:8px;border:1px solid #E3E6EC;background:#FFFFFF;font:inherit;font-size:14px;color:#0B0B0F;outline:none}
.ob-auth-field input::placeholder{color:#A2AABA}
.ob-auth-field input:focus,.ob-auth-pw input:focus{border-color:${BLUE};outline:3px solid rgba(47,116,235,.18)}
.ob-auth-pw{position:relative;display:block}
.ob-auth-pw input{padding-right:96px}
.ob-auth-pw button{position:absolute;right:6px;top:6px;height:30px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:${BLUE};font:inherit;font-size:12px;font-weight:500;cursor:pointer}
.ob-auth-link,.ob-auth-foot a,.ob-auth-linkbtn{color:${BLUE};font-weight:500;text-decoration:none}
.ob-auth-link{font-size:13px}
.ob-auth-link:hover,.ob-auth-foot a:hover,.ob-auth-linkbtn:hover{text-decoration:underline}
.ob-auth-linkbtn{border:0;background:none;padding:0;font:inherit;font-size:13px;cursor:pointer}
.ob-auth-submit{height:44px;border:0;border-radius:8px;background:linear-gradient(180deg,#4F8BFF 0%,${BLUE} 100%);color:#FFFFFF;font:inherit;font-size:15px;font-weight:500;cursor:pointer;margin-top:4px}
.ob-auth-submit:hover{background:linear-gradient(180deg,#5B93FF 0%,#2563EB 100%)}
.ob-auth-submit:disabled{opacity:.7;cursor:progress}
.ob-auth-foot{margin:0;text-align:center;font-size:13px;color:#5F6B7D}
.ob-auth-msg{margin:0;padding:10px 12px;border-radius:8px;background:#FEF2F2;color:#B91C1C;font-size:13px;line-height:1.45}
.ob-auth-msg.ok{background:#ECFDF3;color:#166534}
.ob-auth-hint{margin:-4px 0 0;font-size:12px;color:#8A94A6}
.ob-auth-hint.ok{color:#166534}
.ob-auth-check a{color:#2F74EB;text-decoration:none}
.ob-auth-check{display:flex;align-items:center;gap:8px;font-size:13px;color:#5F6B7D;cursor:pointer}
.ob-auth-check input{width:16px;height:16px;accent-color:${BLUE}}
.ob-auth-code{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.ob-auth-code input{height:52px;width:100%;box-sizing:border-box;text-align:center;border-radius:10px;border:1px solid #E3E6EC;background:#FFFFFF;font-family:Roboto, Arial, sans-serif;font-size:22px;font-weight:500;text-transform:uppercase;outline:none;color:#0B0B0F}
.ob-auth-code input:focus{border-color:${BLUE};outline:3px solid rgba(47,116,235,.18)}
@media (max-width: 900px){.ob-auth{grid-template-columns:1fr}.ob-auth-brand{display:none}.ob-auth-main{align-items:flex-start;padding-top:72px}}
@media (prefers-reduced-motion: reduce){.ob-auth *{transition:none!important}}
`;
