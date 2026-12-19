"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Upload,
  XCircle,
} from "lucide-react";
import { formatIDR } from "@/lib/utils";

const ADMIN_WA_DISPLAY = "081224936890";
const ADMIN_WA_INTL = "6281224936890";

interface OrderStatusPayload {
  ok: boolean;
  orderCode: string;
  phoneMasked: string;
  profile: string;
  uptimeLabel: string;
  amount: number;
  status: "waiting_approval" | "approved" | "rejected";
  rejectReason: string | null;
  voucherStatus: "pending" | "created" | "failed";
  voucherCode: string | null;
  waStatus: "pending" | "sent" | "failed";
  dnsName: string;
  directLoginUrl: string | null;
}

const STORAGE_KEY = "salikur_last_qris_order";

export function BeliVoucherClient({
  serverSlug,
  serverName,
  profile,
  price,
  uptimeLabel,
  dnsName,
  clientMac,
  clientIp,
  loginUrl,
  initialOrderCode,
}: {
  serverSlug: string;
  serverName: string;
  profile: string;
  price: number;
  uptimeLabel: string;
  dnsName: string;
  clientMac: string;
  clientIp: string;
  loginUrl: string;
  initialOrderCode?: string;
}) {
  const [phone, setPhone] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeOrderCode, setActiveOrderCode] = useState(
    initialOrderCode?.trim().toUpperCase() || ""
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatusPayload | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  const previewUrl = useMemo(
    () => (proofFile ? URL.createObjectURL(proofFile) : null),
    [proofFile]
  );

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // Restore last active order from localStorage if user refreshed the page
  useEffect(() => {
    if (activeOrderCode) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved && /^SVQ-\d{8}-[A-F0-9]{6}$/.test(saved)) {
          setActiveOrderCode(saved);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeOrderCode]);

  // Poll order status every 4 seconds while waiting approval or voucher creation
  useEffect(() => {
    if (!activeOrderCode) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function fetchStatus() {
      try {
        const res = await fetch(
          `/api/public/hotspot-orders/${encodeURIComponent(activeOrderCode)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          if (res.status === 404 && !cancelled) {
            try {
              window.localStorage.removeItem(STORAGE_KEY);
            } catch {
              // ignore
            }
            setActiveOrderCode("");
            setOrderStatus(null);
          }
          return;
        }
        const data = (await res.json()) as OrderStatusPayload;
        if (!cancelled && data.ok) {
          setOrderStatus(data);
          const stillWaiting =
            data.status === "waiting_approval" ||
            (data.status === "approved" && data.voucherStatus === "pending");
          if (stillWaiting) {
            timer = setTimeout(fetchStatus, 4000);
          }
        }
      } catch {
        if (!cancelled) {
          timer = setTimeout(fetchStatus, 6000);
        }
      }
    }

    void fetchStatus();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeOrderCode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!phone.trim()) {
      setErrorMsg("Masukkan nomor WhatsApp Anda.");
      return;
    }
    if (!proofFile) {
      setErrorMsg("Upload foto/screenshot bukti pembayaran QRIS terlebih dahulu.");
      return;
    }

    const fd = new FormData();
    fd.set("phone", phone.trim());
    fd.set("proof", proofFile);
    fd.set("server", serverSlug);
    if (clientMac) fd.set("mac", clientMac);
    if (clientIp) fd.set("ip", clientIp);
    if (loginUrl) fd.set("login_url", loginUrl);

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/hotspot-orders", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        ok: boolean;
        orderCode?: string;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.orderCode) {
        setErrorMsg(json.error || "Gagal mengirim bukti pembayaran.");
        return;
      }

      try {
        window.localStorage.setItem(STORAGE_KEY, json.orderCode);
      } catch {
        // ignore
      }
      setActiveOrderCode(json.orderCode);
      setOrderStatus(null);
    } catch {
      setErrorMsg("Koneksi gagal. Periksa jaringan WiFi Anda lalu coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetOrder() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveOrderCode("");
    setOrderStatus(null);
    setProofFile(null);
    setErrorMsg(null);
  }

  async function handleCopyVoucher(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  // ---- ORDER STATUS VIEW ----
  if (activeOrderCode) {
    const status = orderStatus?.status ?? "waiting_approval";

    if (status === "approved" && orderStatus?.voucherCode) {
      return (
        <section className="space-y-4 rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 shadow-xl">
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
              <CheckCircle2 className="size-7" />
            </div>
            <h2 className="text-lg font-bold text-white">
              Pembayaran Disetujui!
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Order <span className="font-mono">{orderStatus.orderCode}</span> •{" "}
              {orderStatus.uptimeLabel}
            </p>
          </div>

          <div className="rounded-xl border-2 border-dashed border-emerald-400/60 bg-slate-950 p-4 text-center">
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Kode Voucher WiFi Anda (Huruf Kecil)
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.2em] text-emerald-300">
              {orderStatus.voucherCode}
            </p>
            <button
              type="button"
              onClick={() => handleCopyVoucher(orderStatus.voucherCode!)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              <Copy className="size-3.5" />
              {copied ? "Kode Tersalin!" : "Salin Kode Voucher"}
            </button>
          </div>

          <p className="text-center text-xs text-slate-300">
            {orderStatus.waStatus === "sent"
              ? `Kode voucher juga sudah dikirim ke WhatsApp ${orderStatus.phoneMasked}.`
              : `Simpan / screenshot kode di atas. (Pengiriman WA ke ${orderStatus.phoneMasked} sedang diproses/tertunda.)`}
          </p>

          {orderStatus.directLoginUrl ? (
            <a
              href={orderStatus.directLoginUrl}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <ExternalLink className="size-4" />
              Login Internet Sekarang
            </a>
          ) : (
            <a
              href={`http://${dnsName}/login`}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <ExternalLink className="size-4" />
              Buka Halaman Login WiFi
            </a>
          )}

          <button
            type="button"
            onClick={handleResetOrder}
            className="w-full rounded-xl border border-slate-700 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Beli Voucher Lagi
          </button>
        </section>
      );
    }

    if (status === "rejected") {
      return (
        <section className="space-y-4 rounded-2xl border border-rose-500/40 bg-slate-900 p-5 text-center shadow-xl">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
            <XCircle className="size-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Order Ditolak</h2>
            <p className="mt-1 font-mono text-xs text-slate-400">
              {orderStatus?.orderCode ?? activeOrderCode}
            </p>
            <p className="mt-2 text-sm text-rose-200">
              {orderStatus?.rejectReason ||
                "Bukti pembayaran tidak valid atau dana belum masuk."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetOrder}
            className="w-full rounded-xl bg-cyan-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-400"
          >
            Buat Order &amp; Upload Ulang
          </button>
        </section>
      );
    }

    return (
      <section className="space-y-4 rounded-2xl border border-amber-500/40 bg-slate-900 p-5 text-center shadow-xl">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
          <Clock className="size-7" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-white">
            Menunggu Konfirmasi Admin
          </h2>
          <p className="mt-1 font-mono text-xs text-slate-400">
            Order ID: {orderStatus?.orderCode ?? activeOrderCode}
          </p>
        </div>

        <p className="text-xs leading-relaxed text-slate-300">
          Bukti pembayaran sebesar <strong>{formatIDR(price)}</strong> sudah
          dikirim ke admin Telegram <strong>{serverName}</strong>. Halaman ini
          akan otomatis menampilkan kode voucher begitu disetujui (kode juga
          dikirim ke WhatsApp Anda).
        </p>

        <div className="inline-flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1.5 text-xs text-amber-200">
          <Loader2 className="size-3.5 animate-spin" />
          Memeriksa status otomatis...
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-center">
          <p className="text-[11px] leading-relaxed text-emerald-100">
            Jika dalam <strong>5 menit</strong> tidak ada balasan, silakan
            kirim bukti pembayaran secara manual ke WhatsApp Admin:
          </p>
          <a
            href={`https://wa.me/${ADMIN_WA_INTL}?text=${encodeURIComponent(
              `Halo Admin ${serverName}, saya sudah membayar QRIS untuk Order ID ${orderStatus?.orderCode ?? activeOrderCode} (${formatIDR(price)}). Mohon dibantu konfirmasi.`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <MessageCircle className="size-4" />
            Hubungi WhatsApp Admin ({ADMIN_WA_DISPLAY})
          </a>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleResetOrder}
            className="flex-1 rounded-xl border border-slate-700 py-2.5 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            Order Baru
          </button>
        </div>
      </section>
    );
  }

  // ---- CHECKOUT FORM VIEW ----
  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl"
    >
      {/* Package Banner */}
      <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3">
        <div>
          <p className="text-xs font-medium text-cyan-200">Paket WiFi</p>
          <p className="text-sm font-bold text-white">
            Profil {profile} • {uptimeLabel}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-cyan-200">Harga</p>
          <p className="font-mono text-lg font-extrabold text-white">
            {formatIDR(price)}
          </p>
        </div>
      </div>

      {/* Static QRIS DANA Bisnis Card */}
      <div className="space-y-2 rounded-xl border border-slate-700 bg-white p-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/qris-salikur.jpg"
          alt="QRIS Salikur Konter"
          className="mx-auto max-h-[340px] w-auto rounded-lg object-contain"
        />
        <p className="text-[11px] font-medium text-slate-700">
          Scan &amp; transfer tepat <strong>{formatIDR(price)}</strong> ke QRIS{" "}
          <strong>Salikur, Konter</strong>
        </p>
        <a
          href="/images/qris-salikur.jpg"
          download="QRIS-Salikur-Konter.jpg"
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
        >
          <Download className="size-3.5" />
          Download Gambar QRIS
        </a>
      </div>

      {errorMsg ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      ) : null}

      {/* WhatsApp Number */}
      <div className="space-y-1.5">
        <label
          htmlFor="wa-phone"
          className="block text-xs font-semibold text-slate-200"
        >
          Nomor WhatsApp Penerima Voucher
        </label>
        <input
          id="wa-phone"
          type="tel"
          inputMode="tel"
          placeholder="081234567890"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
        />
      </div>

      {/* Proof Screenshot Upload */}
      <div className="space-y-1.5">
        <label
          htmlFor="proof-file"
          className="block text-xs font-semibold text-slate-200"
        >
          Upload Screenshot Bukti Berhasil Bayar
        </label>
        <label
          htmlFor="proof-file"
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-600 bg-slate-950 px-3 py-4 text-center transition hover:border-cyan-400"
        >
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Preview bukti bayar"
              className="max-h-40 rounded-lg object-contain"
            />
          ) : (
            <>
              <Upload className="mb-1.5 size-5 text-cyan-400" />
              <span className="text-xs font-medium text-slate-300">
                Ketuk untuk pilih foto bukti transfer
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                JPG, PNG, atau WEBP (maks. 5 MB)
              </span>
            </>
          )}
          <input
            id="proof-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Mengirim Bukti ke Admin...
          </>
        ) : (
          "Kirim Bukti Pembayaran"
        )}
      </button>

      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center">
        <p className="text-[11px] leading-relaxed text-emerald-100">
          Jika dalam <strong>5 menit</strong> tidak ada balasan, kirim bukti
          pembayaran secara manual ke WhatsApp Admin:
        </p>
        <a
          href={`https://wa.me/${ADMIN_WA_INTL}?text=${encodeURIComponent(
            `Halo Admin ${serverName}, saya ingin mengirim bukti pembayaran QRIS manual untuk paket ${profile} (${formatIDR(price)}).`
          )}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
        >
          <MessageCircle className="size-4" />
          Hubungi WhatsApp Admin ({ADMIN_WA_DISPLAY})
        </a>
      </div>

      {loginUrl ? (
        <a
          href={loginUrl}
          className="block text-center text-xs text-slate-400 underline hover:text-white"
        >
          Kembali ke halaman login hotspot
        </a>
      ) : null}
    </form>
  );
}
