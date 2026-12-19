import { formatIDR } from "@/lib/utils";
import { buildHotspotLoginUrl } from "@/lib/voucher-generator";

export interface FonnteSendResult {
  ok: boolean;
  messageId: string | null;
  error: string | null;
}

/**
 * Normalizes an Indonesian phone number to Fonnte format (`628xxxxxxxxx`).
 * Returns null if invalid.
 */
export function normalizeWhatsappNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith("0")) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith("8")) {
    normalized = `62${normalized}`;
  } else if (!normalized.startsWith("62")) {
    return null;
  }

  if (!/^628\d{7,12}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function buildVoucherWhatsappMessage(params: {
  serverName: string;
  orderCode: string;
  profile: string;
  uptimeLabel: string;
  amount: number;
  voucherCode: string;
  password?: string;
  dnsName: string;
}): string {
  const isCodeOnly = !params.password || params.password === params.voucherCode;
  const loginLink = buildHotspotLoginUrl(
    params.dnsName,
    params.voucherCode,
    params.password || params.voucherCode
  );

  const lines = [
    `✅ *Pembayaran Voucher WiFi Disetujui!*`,
    `Terima kasih telah membeli voucher *${params.serverName}*.`,
    ``,
    `Order ID : *${params.orderCode}*`,
    `Paket    : *${params.profile}* (${params.uptimeLabel})`,
    `Harga    : *${formatIDR(params.amount)}*`,
    ``,
    isCodeOnly
      ? `🔑 *Kode Voucher:* \`${params.voucherCode}\`\n_(Masukkan huruf kecil semua)_`
      : `🔑 *Username:* \`${params.voucherCode}\`\n🔐 *Password:* \`${params.password}\``,
    ``,
    `🌐 Login langsung:`,
    loginLink,
    ``,
    `Simpan pesan ini sebagai bukti pembelian Anda.`,
  ];

  return lines.join("\n");
}

export function buildRejectedWhatsappMessage(params: {
  serverName: string;
  orderCode: string;
  profile: string;
  amount: number;
  reason?: string | null;
}): string {
  const lines = [
    `❌ *Pembelian Voucher WiFi Ditolak*`,
    `Mohon maaf, pesanan voucher *${params.serverName}* Anda belum dapat disetujui.`,
    ``,
    `Order ID : *${params.orderCode}*`,
    `Paket    : *${params.profile}*`,
    `Nominal  : *${formatIDR(params.amount)}*`,
    `Alasan   : ${params.reason?.trim() || "Bukti pembayaran tidak valid atau dana belum masuk."}`,
    ``,
    `Silakan lakukan upload ulang bukti pembayaran yang sesuai atau hubungi admin jika dana sudah terpotong.`,
  ];

  return lines.join("\n");
}

export async function sendFonnteMessage(params: {
  target: string;
  message: string;
}): Promise<FonnteSendResult> {
  const token = process.env.FONNTE_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      messageId: null,
      error: "FONNTE_TOKEN belum dikonfigurasi di environment server.",
    };
  }

  const endpoint =
    process.env.FONNTE_API_URL?.trim() || "https://api.fonnte.com/send";

  const body = new URLSearchParams({
    target: params.target,
    message: params.message,
    countryCode: "62",
  });

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    });

    const json = (await res.json().catch(() => null)) as {
      status?: boolean;
      id?: Array<string | number> | string | number;
      reason?: string;
      detail?: string;
    } | null;

    if (!res.ok || !json || json.status !== true) {
      return {
        ok: false,
        messageId: null,
        error:
          json?.reason ||
          json?.detail ||
          `Fonnte HTTP ${res.status}`,
      };
    }

    const rawId = Array.isArray(json.id) ? json.id[0] : json.id;
    return {
      ok: true,
      messageId: rawId !== undefined && rawId !== null ? String(rawId) : null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      messageId: null,
      error: err instanceof Error ? err.message : "Gagal menghubungi Fonnte",
    };
  }
}
