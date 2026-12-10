/**
 * Mode suara Aurora AI tanpa tombol: rekam mikrofon terus, deteksi awal/akhir ucapan (VAD berbasis energi),
 * lalu kirim tiap ucapan sebagai WAV 16 kHz mono. Tidak bergantung pada SpeechRecognition peramban,
 * sehingga jalan di Chrome, Safari (iOS), Firefox, dan Samsung Internet.
 */

export type VoiceEvents = {
  /** Satu ucapan selesai (sudah dipotong hening). */
  onUtterance: (wav: Blob) => void;
  /** Level suara 0–1 untuk animasi orb. */
  onLevel?: (level: number) => void;
  /** Pengguna mulai berbicara. */
  onSpeechStart?: () => void;
};

const TARGET_RATE = 16000;
const SILENCE_MS = 750; // jeda hening yang dianggap akhir kalimat (lebih cepat merespons)
const MIN_SPEECH_MS = 350;
const MAX_SPEECH_MS = 30000;
const PREROLL_MS = 300;

export class VoiceLoop {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  private speaking = false;
  private loudFrames = 0;
  private silentMs = 0;
  private speechMs = 0;
  private noise = 0.004;
  private paused = false;

  constructor(private ev: VoiceEvents) {}

  /** Minta izin mikrofon & mulai mendengar. Melempar galat bila izin ditolak / tidak didukung. */
  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(2048, 1, 1);
    const frameMs = (2048 / this.ctx.sampleRate) * 1000;
    const preFrames = Math.ceil(PREROLL_MS / frameMs);
    this.node.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const buf = new Float32Array(input);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
      const rms = Math.sqrt(sum / buf.length);
      this.ev.onLevel?.(Math.min(1, rms * 12));
      if (this.paused) return;
      const thr = Math.max(0.012, this.noise * 3.2);
      if (!this.speaking) {
        // Lantai bising adaptif selama hening.
        this.noise = this.noise * 0.95 + rms * 0.05;
        this.preroll.push(buf);
        if (this.preroll.length > preFrames) this.preroll.shift();
        this.loudFrames = rms > thr ? this.loudFrames + 1 : 0;
        if (this.loudFrames >= 2) {
          this.speaking = true;
          this.chunks = [...this.preroll];
          this.preroll = [];
          this.silentMs = 0;
          this.speechMs = 0;
          this.ev.onSpeechStart?.();
        }
        return;
      }
      this.chunks.push(buf);
      this.speechMs += frameMs;
      this.silentMs = rms > thr * 0.7 ? 0 : this.silentMs + frameMs;
      if (this.silentMs >= SILENCE_MS || this.speechMs >= MAX_SPEECH_MS) this.finish();
    };
    this.src.connect(this.node);
    this.node.connect(this.ctx.destination);
  }

  private finish() {
    const chunks = this.chunks;
    this.chunks = [];
    this.speaking = false;
    this.loudFrames = 0;
    if (this.speechMs - this.silentMs < MIN_SPEECH_MS || !this.ctx) return;
    this.ev.onUtterance(encodeWav(chunks, this.ctx.sampleRate));
  }

  /** Hentikan sementara (mis. saat AI menjawab) agar suara AI tidak ikut terekam. */
  pause() {
    this.paused = true;
    this.speaking = false;
    this.chunks = [];
    this.preroll = [];
    this.loudFrames = 0;
  }
  resume() {
    this.paused = false;
  }
  get isPaused() {
    return this.paused;
  }

  stop() {
    this.paused = true;
    try {
      this.node?.disconnect();
      this.src?.disconnect();
    } catch {
      /* sudah terputus */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => undefined);
    this.node = null;
    this.src = null;
    this.stream = null;
    this.ctx = null;
  }
}

/** Gabung, turunkan ke 16 kHz, dan bungkus sebagai WAV PCM 16-bit mono. */
function encodeWav(chunks: Float32Array[], rate: number): Blob {
  const len = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(len);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  const ratio = rate / TARGET_RATE;
  const outLen = Math.floor(len / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    // Rata-rata sederhana per jendela (anti-aliasing kasar).
    const a = Math.floor(i * ratio);
    const b = Math.min(len, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += all[j]!;
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const dv = new DataView(buf);
  const w = (p: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(p + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  dv.setUint32(4, 36 + pcm.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, TARGET_RATE, true);
  dv.setUint32(28, TARGET_RATE * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  w(36, "data");
  dv.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: "audio/wav" });
}

/** Ubah jawaban markdown menjadi teks yang enak diucapkan. */
export function speakable(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\n{2,}/g, ". ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

/** Ucapkan teks dengan suara Indonesia bila ada. Resolve saat selesai / dibatalkan. */
export function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth || !text) return resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "id-ID";
    const v = synth.getVoices().find((x) => x.lang?.toLowerCase().startsWith("id"));
    if (v) u.voice = v;
    u.rate = 1.03;
    let done = false;
    const end = () => {
      if (!done) {
        done = true;
        clearTimeout(guard);
        resolve();
      }
    };
    // Pengaman: beberapa peramban tidak memicu onend.
    const guard = setTimeout(end, Math.min(90000, 4000 + text.length * 90));
    u.onend = end;
    u.onerror = end;
    synth.speak(u);
  });
}

/** Pecah jawaban menjadi potongan kalimat; potongan pertama dibuat pendek agar suara cepat mulai. */
export function chunks(text: string): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]*\s*/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    const limit = out.length === 0 ? 120 : 260;
    if (cur && (cur + " " + s).length > limit) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Pengucap suara natural: tiap potongan diubah ke audio oleh server (Gemini TTS, suara manusia),
 * potongan berikutnya diambil sambil potongan sekarang diputar. Gagal → suara peramban.
 */
export class Speaker {
  private audio: HTMLAudioElement;
  private stopped = false;
  private urls: string[] = [];
  private natural = true;
  private wake: (() => void) | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.setAttribute("playsinline", "");
    // Buka kunci pemutaran (iOS) dalam gestur ketukan: putar senyap sesaat.
    this.audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
    void this.audio.play().catch(() => undefined);
  }

  private fetchAudio(text: string): Promise<string | null> {
    if (!this.natural || !text) return Promise.resolve(null);
    return fetch("/api/ai/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) })
      .then(async (r) => {
        if (!r.ok || !(r.headers.get("content-type") ?? "").includes("audio")) {
          // Layanan suara natural tidak tersedia → pakai suara peramban untuk sisa sesi.
          if (r.status === 503 || r.status === 429) this.natural = false;
          return null;
        }
        const u = URL.createObjectURL(await r.blob());
        this.urls.push(u);
        return u;
      })
      .catch(() => null);
  }

  private play(url: string): Promise<void> {
    return new Promise((resolve) => {
      const a = this.audio;
      const done = () => {
        a.onended = null;
        a.onerror = null;
        this.wake = null;
        resolve();
      };
      this.wake = done;
      a.onended = done;
      a.onerror = done;
      a.src = url;
      a.play().catch(done);
    });
  }

  /** Ucapkan seluruh teks; resolve saat selesai atau dihentikan. */
  async say(text: string): Promise<void> {
    this.stopped = false;
    const parts = chunks(text);
    let next = this.fetchAudio(parts[0] ?? "");
    for (let i = 0; i < parts.length && !this.stopped; i++) {
      const url = await next;
      if (this.stopped) break;
      next = i + 1 < parts.length ? this.fetchAudio(parts[i + 1]!) : Promise.resolve(null);
      if (url) await this.play(url);
      else await speak(parts[i]!);
    }
    this.cleanup();
  }

  stop() {
    this.stopped = true;
    try {
      this.audio.pause();
    } catch {
      /* abaikan */
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* abaikan */
    }
    this.wake?.();
  }

  private cleanup() {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }
}
