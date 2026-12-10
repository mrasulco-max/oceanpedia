/**
 * "Telepon" Aurora AI: audio dua arah real-time ke Gemini Live (WebSocket) dengan token sesaat dari server.
 * Mikrofon terus mengalir (PCM 16 kHz) — pengguna bisa menyela kapan saja seperti teleponan;
 * suara AI (PCM 24 kHz) diputar berurutan dan langsung dihentikan saat server mengirim `interrupted`.
 */

export type LiveHandlers = {
  onState: (s: "connecting" | "listening" | "speaking" | "ended") => void;
  onCaption?: (who: "user" | "ai", text: string) => void;
  onTurn?: (user: string, ai: string) => void;
  onLevel?: (level: number) => void;
  onError?: (msg: string) => void;
};

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export class LiveCall {
  private ws: WebSocket | null = null;
  private inCtx: AudioContext | null = null;
  private outCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private proc: ScriptProcessorNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private playing = new Set<AudioBufferSourceNode>();
  private nextTime = 0;
  private muted = false;
  private ended = false;
  private userText = "";
  private aiText = "";
  private speakTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private h: LiveHandlers) {
    // Dibuat sinkron di dalam ketukan pengguna agar keluaran suara tidak diblokir (iOS/Chrome).
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.outCtx = new AC({ sampleRate: 24000 });
    this.inCtx = new AC();
    void this.outCtx.resume().catch(() => undefined);
    void this.inCtx.resume().catch(() => undefined);
  }

  /** Minta izin mikrofon lebih dulu (dipanggil segera setelah ketukan). */
  async openMic(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  }

  async start(token: string, model: string): Promise<void> {
    this.h.onState("connecting");
    if (!this.stream) await this.openMic();
    await Promise.all([this.outCtx!.resume(), this.inCtx!.resume()]);

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${WS}?access_token=${encodeURIComponent(token)}`);
      this.ws = ws;
      let ready = false;
      const timer = setTimeout(() => !ready && reject(new Error("timeout")), 12000);
      ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${model}` } }));
      ws.onerror = () => !ready && reject(new Error("ws"));
      ws.onclose = (e) => {
        clearTimeout(timer);
        if (!ready) reject(new Error(e.reason || "closed"));
        else if (!this.ended) {
          this.h.onError?.(e.reason ? `Panggilan terputus: ${e.reason}` : "Panggilan terputus.");
          this.end();
        }
      };
      ws.onmessage = async (ev) => {
        const raw = typeof ev.data === "string" ? ev.data : await (ev.data as Blob).text();
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.setupComplete && !ready) {
          ready = true;
          clearTimeout(timer);
          resolve();
          return;
        }
        this.onServer(msg);
      };
    });

    this.startMic();
    this.h.onState("listening");
    // AI menyapa lebih dulu, seperti mengangkat telepon.
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text: "(Panggilan baru saja tersambung. Sapa pengguna dengan singkat.)" }] }], turnComplete: true } });
  }

  private send(o: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(o));
  }

  private startMic() {
    const ctx = this.inCtx!;
    this.src = ctx.createMediaStreamSource(this.stream!);
    this.proc = ctx.createScriptProcessor(2048, 1, 1);
    const ratio = ctx.sampleRate / 16000;
    this.proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) sum += input[i]! * input[i]!;
      if (this.playing.size === 0) this.h.onLevel?.(Math.min(1, Math.sqrt(sum / input.length) * 12));
      if (this.muted || this.ended) return;
      const n = Math.floor(input.length / ratio);
      const pcm = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.floor(i * ratio);
        const b = Math.min(input.length, Math.floor((i + 1) * ratio));
        let s = 0;
        for (let j = a; j < b; j++) s += input[j]!;
        const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      this.send({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: "audio/pcm;rate=16000" } } });
    };
    this.src.connect(this.proc);
    this.proc.connect(ctx.destination);
  }

  private onServer(msg: Record<string, unknown>) {
    const sc = msg.serverContent as
      | {
          modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
          interrupted?: boolean;
          turnComplete?: boolean;
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
        }
      | undefined;
    if (msg.goAway) this.h.onError?.("Sesi hampir berakhir — tutup lalu telepon lagi bila perlu.");
    if (!sc) return;
    if (sc.inputTranscription?.text) {
      this.userText += sc.inputTranscription.text;
      this.h.onCaption?.("user", this.userText.trim());
    }
    if (sc.outputTranscription?.text) {
      this.aiText += sc.outputTranscription.text;
      this.h.onCaption?.("ai", this.aiText.trim());
    }
    for (const p of sc.modelTurn?.parts ?? []) {
      if (p.inlineData?.data && (p.inlineData.mimeType ?? "audio").startsWith("audio")) this.play(p.inlineData.data);
    }
    if (sc.interrupted) this.stopPlayback();
    if (sc.turnComplete) {
      if (this.userText.trim() || this.aiText.trim()) this.h.onTurn?.(this.userText.trim(), this.aiText.trim());
      this.userText = "";
      this.aiText = "";
    }
  }

  private play(data: string) {
    const ctx = this.outCtx;
    if (!ctx || this.ended) return;
    const bin = atob(data);
    const n = bin.length >> 1;
    const buf = ctx.createBuffer(1, n, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
      if (v >= 0x8000) v -= 0x10000;
      ch[i] = v / 0x8000;
    }
    let peak = 0;
    for (let i = 0; i < n; i += 64) peak = Math.max(peak, Math.abs(ch[i]!));
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.nextTime);
    node.start(at);
    this.nextTime = at + buf.duration;
    this.playing.add(node);
    this.h.onState("speaking");
    this.h.onLevel?.(Math.min(1, peak * 1.4));
    node.onended = () => {
      this.playing.delete(node);
      if (this.playing.size === 0) {
        if (this.speakTimer) clearTimeout(this.speakTimer);
        this.speakTimer = setTimeout(() => this.playing.size === 0 && !this.ended && this.h.onState("listening"), 250);
      }
    };
  }

  /** Hentikan suara AI (pengguna menyela). */
  stopPlayback() {
    for (const n of this.playing) {
      try {
        n.stop();
      } catch {
        /* sudah berhenti */
      }
    }
    this.playing.clear();
    this.nextTime = 0;
    if (!this.ended) this.h.onState("listening");
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) this.send({ realtimeInput: { audioStreamEnd: true } });
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.stopPlayback();
    try {
      this.proc?.disconnect();
      this.src?.disconnect();
    } catch {
      /* abaikan */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.inCtx?.close().catch(() => undefined);
    void this.outCtx?.close().catch(() => undefined);
    try {
      this.ws?.close();
    } catch {
      /* abaikan */
    }
    this.h.onState("ended");
  }
}
