"use client";

import { useEffect, useRef, useState } from "react";
import { removePushSubscription, savePushSubscription, sendTestNotification } from "@/app/(member)/profil/push-actions";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState = "loading" | "unconfigured" | "unsupported" | "ios-install" | "blocked" | "off" | "on";

type Nav = Navigator & { standalone?: boolean };
type InstallEvent = Event & { prompt: () => Promise<void> };

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Nav).standalone === true;

function appKey(b64: string) {
  const raw = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function detect(): Promise<PushState> {
  if (!VAPID) return "unconfigured";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (isIos() && !isStandalone()) return "ios-install";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  // Browser bisa masih memegang langganan lama padahal barisnya sudah tidak ada
  // di server (mis. akun pernah dibersihkan admin). Simpan ulang dulu supaya
  // status "aktif" di sini berarti server benar-benar tahu ke mana mengirim.
  const j = sub.toJSON();
  const saved = await savePushSubscription({ endpoint: j.endpoint ?? "", p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
  return saved.ok ? "on" : "off";
}

export function usePush() {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void detect().catch(() => "unsupported" as const).then((s) => { if (live) setState(s); });
    return () => { live = false; };
  }, []);

  const enable = async () => {
    setBusy(true); setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "blocked" : "off"); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey(VAPID) });
      const j = sub.toJSON();
      const r = await savePushSubscription({ endpoint: j.endpoint ?? "", p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
      if (!r.ok) { await sub.unsubscribe(); setError(r.error ?? "Gagal mengaktifkan."); return; }
      setState("on");
    } catch { setError("Notifikasi belum bisa diaktifkan di HP ini."); } finally { setBusy(false); }
  };

  const disable = async () => {
    setBusy(true); setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      await sub?.unsubscribe();
      await removePushSubscription(endpoint);
      setState("off");
    } catch { setError("Belum bisa dimatikan. Coba lagi."); } finally { setBusy(false); }
  };

  return { state, busy, error, enable, disable };
}

const IOS_STEPS = (
  <ol className="list-decimal space-y-1 pl-5 text-sm text-on-surface-variant">
    <li>Buka halaman ini di Safari.</li>
    <li>Ketuk tombol Bagikan (kotak dengan panah ke atas).</li>
    <li>Pilih <b>Tambah ke Layar Utama</b>, lalu buka Samsara dari ikon baru.</li>
    <li>Kembali ke sini dan aktifkan notifikasi.</li>
  </ol>
);

// Bagian "Notifikasi di HP ini" di profil.
export function PushSettings() {
  const { state, busy, error, enable, disable } = usePush();
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);

  const testPush = async () => {
    setTesting(true); setTest(null);
    try { setTest(await sendTestNotification()); }
    catch { setTest({ ok: false, message: "Notifikasi tes gagal dikirim. Coba lagi." }); }
    finally { setTesting(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      {state === "loading" && <p className="text-sm text-on-surface-variant">Memeriksa HP ini...</p>}
      {state === "unconfigured" && <p className="text-sm text-on-surface-variant">Notifikasi push belum diaktifkan oleh Samsara. Info tetap masuk ke Inbox.</p>}
      {state === "unsupported" && <p className="text-sm text-on-surface-variant">Browser ini belum mendukung notifikasi push. Info tetap masuk ke Inbox.</p>}
      {state === "ios-install" && (<><p className="text-[15px]">Di iPhone, notifikasi hanya jalan setelah Samsara ditambahkan ke Layar Utama.</p>{IOS_STEPS}</>)}
      {state === "blocked" && <p className="text-[15px]">Notifikasi diblokir untuk situs ini. Buka pengaturan browser atau HP, izinkan notifikasi untuk Samsara, lalu muat ulang halaman.</p>}
      {state === "off" && (<><p className="text-[15px]">Dapat kabar paket yang akan habis, undangan event, dan pengumuman langsung di HP ini.</p>
        <button type="button" className="btn btn-dark md:!w-auto md:self-start md:px-8" disabled={busy} onClick={enable}>{busy ? "Mengaktifkan..." : "Aktifkan notifikasi"}</button></>)}
      {state === "on" && (<><p className="text-[15px] font-semibold">Notifikasi aktif di HP ini.</p>
        <div className="flex flex-col gap-3 md:flex-row">
          <button type="button" className="btn btn-dark md:!w-auto md:px-8" disabled={testing} onClick={testPush}>{testing ? "Mengirim..." : "Kirim notifikasi tes"}</button>
          <button type="button" className="btn btn-outline md:!w-auto md:px-8" disabled={busy} onClick={disable}>{busy ? "Mematikan..." : "Matikan di HP ini"}</button>
        </div>
        {test && <p role={test.ok ? "status" : "alert"} className={test.ok ? "text-sm text-on-surface-variant" : "alert"}>{test.message}</p>}</>)}
      {error && <p role="alert" className="alert">{error}</p>}
    </div>
  );
}

const DISMISS = "smg-onboard-dismissed";

// Kartu di beranda: pasang ke Layar Utama dan aktifkan notifikasi. Hilang sendiri kalau keduanya beres.
// force: dipakai di layar sambutan (/mulai), selalu tampil walau pernah ditutup di beranda.
export function OnboardingCard({ force = false }: { force?: boolean } = {}) {
  const { state, busy, error, enable } = usePush();
  const [standalone, setStandalone] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [ios, setIos] = useState(false);
  const prompt = useRef<InstallEvent | null>(null);
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setStandalone(isStandalone()); setIos(isIos()); setDismissed(localStorage.getItem(DISMISS) === "1");
    });
    const onPrompt = (e: Event) => { e.preventDefault(); prompt.current = e as InstallEvent; setCanPrompt(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if ((dismissed && !force) || standalone === null || state === "loading") return null;
  const needInstall = !standalone && (ios || canPrompt);
  const needPush = state === "off";
  if (!needInstall && !needPush) return null;

  return (
    <section aria-labelledby="onboard" className="m-card flex flex-col gap-3">
      <p className="label label-accent">Langkah berikutnya</p>
      <h2 id="onboard" className="section-title">Pasang Samsara di HP kamu</h2>
      {needInstall && (
        <div className="flex flex-col gap-2">
          <p className="text-[15px]">Tambahkan ke Layar Utama supaya kartu member bisa dibuka cepat di outlet.</p>
          {ios ? IOS_STEPS : (
            <button type="button" className="btn btn-dark md:!w-auto md:self-start md:px-8"
              onClick={async () => { await prompt.current?.prompt(); prompt.current = null; setCanPrompt(false); }}>Pasang di Layar Utama</button>
          )}
        </div>
      )}
      {needPush && (
        <div className="flex flex-col gap-2">
          <p className="text-[15px]">Aktifkan notifikasi untuk kabar paket yang akan habis dan undangan event.</p>
          <button type="button" className="btn btn-dark md:!w-auto md:self-start md:px-8" disabled={busy} onClick={enable}>{busy ? "Mengaktifkan..." : "Aktifkan notifikasi"}</button>
        </div>
      )}
      {error && <p role="alert" className="alert">{error}</p>}
      {!force && <button type="button" className="text-link self-start" onClick={() => { localStorage.setItem(DISMISS, "1"); setDismissed(true); }}>Nanti saja</button>}
    </section>
  );
}
