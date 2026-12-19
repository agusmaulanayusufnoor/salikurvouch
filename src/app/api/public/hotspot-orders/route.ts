import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatIDR } from "@/lib/utils";
import { formatUptimeLabel } from "@/lib/voucher-generator";
import {
  escapeHtml,
  getBotTokenFromSettings,
  sendTelegramPhotoBuffer,
} from "@/lib/telegram/api";
import { normalizeWhatsappNumber } from "@/lib/whatsapp/fonnte";
import {
  buildQrisOrderCode,
  resolveQrisTargetConfig,
  sanitizeLoginUrl,
} from "@/lib/hotspot-qris/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Format form tidak valid." },
      { status: 400 }
    );
  }

  const rawPhone = String(formData.get("phone") ?? "");
  const normalizedPhone = normalizeWhatsappNumber(rawPhone);
  if (!normalizedPhone) {
    return NextResponse.json(
      {
        ok: false,
        error: "Nomor WhatsApp tidak valid. Contoh: 081234567890.",
      },
      { status: 400 }
    );
  }

  const proofFile = formData.get("proof");
  if (!(proofFile instanceof File) || proofFile.size === 0) {
    return NextResponse.json(
      { ok: false, error: "Silakan upload foto bukti pembayaran QRIS." },
      { status: 400 }
    );
  }

  const ext = ALLOWED_TYPES.get(proofFile.type.toLowerCase());
  if (!ext) {
    return NextResponse.json(
      {
        ok: false,
        error: "Format bukti harus berupa gambar JPG, PNG, atau WEBP.",
      },
      { status: 400 }
    );
  }

  if (proofFile.size > MAX_PROOF_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Ukuran foto maksimal 5 MB." },
      { status: 400 }
    );
  }

  const requestedServer = String(formData.get("server") ?? "").trim() || null;
  const clientMac = String(formData.get("mac") ?? "").trim().slice(0, 64) || null;
  const clientIp = String(formData.get("ip") ?? "").trim().slice(0, 64) || null;
  const loginUrl = sanitizeLoginUrl(String(formData.get("login_url") ?? ""));

  let targetCfg;
  try {
    targetCfg = await resolveQrisTargetConfig(requestedServer);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Server tidak ditemukan.",
      },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  // Simple spam protection: max 3 waiting_approval orders per WA number in the last 1 hour
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: pendingCount } = await admin
    .from("hotspot_direct_orders")
    .select("*", { count: "exact", head: true })
    .eq("customer_phone", normalizedPhone)
    .eq("status", "waiting_approval")
    .gte("created_at", oneHourAgo);

  if ((pendingCount ?? 0) >= 3) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Anda sudah memiliki beberapa bukti bayar yang sedang menunggu konfirmasi admin. Mohon tunggu sebentar.",
      },
      { status: 429 }
    );
  }

  const orderCode = buildQrisOrderCode();
  const proofBuffer = Buffer.from(await proofFile.arrayBuffer());
  const storagePath = `hotspot-qris/${orderCode}.${ext}`;

  const { error: uploadErr } = await admin.storage
    .from("deposit-proofs")
    .upload(storagePath, proofBuffer, {
      contentType: proofFile.type,
      upsert: false,
    });

  if (uploadErr) {
    console.error("[hotspot-qris] proof upload failed:", uploadErr.message);
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan foto bukti pembayaran. Coba lagi." },
      { status: 500 }
    );
  }

  const { data: orderRow, error: insertErr } = await admin
    .from("hotspot_direct_orders")
    .insert({
      order_code: orderCode,
      server_id: targetCfg.serverId,
      router_id: targetCfg.routerId,
      package_id: targetCfg.packageId,
      customer_phone: normalizedPhone,
      mikrotik_profile: targetCfg.mikrotikProfile,
      limit_uptime: targetCfg.limitUptime,
      amount: targetCfg.price,
      payment_method: "qris_static_manual",
      proof_file_path: storagePath,
      status: "waiting_approval",
      voucher_status: "pending",
      wa_status: "pending",
      client_mac: clientMac,
      client_ip: clientIp,
      login_url: loginUrl,
    })
    .select("id, order_code, status, amount, mikrotik_profile, limit_uptime")
    .single();

  if (insertErr || !orderRow) {
    console.error("[hotspot-qris] insert order failed:", insertErr?.message);
    return NextResponse.json(
      { ok: false, error: "Gagal mencatat pesanan. Silakan coba lagi." },
      { status: 500 }
    );
  }

  // Forward proof photo + Approve/Reject buttons to Telegram Admin
  const bot = await getBotTokenFromSettings(targetCfg.serverId);
  if (bot?.ownerTelegramId) {
    const captionLines = [
      `🧾 <b>Order Voucher QRIS Baru (${escapeHtml(targetCfg.serverName)})</b>`,
      `Order ID : <code>${escapeHtml(orderRow.order_code)}</code>`,
      `No. WA   : <code>${escapeHtml(normalizedPhone)}</code>`,
      `Paket    : <b>${escapeHtml(targetCfg.mikrotikProfile)}</b> (${escapeHtml(formatUptimeLabel(targetCfg.limitUptime))})`,
      `Nominal  : <b>${formatIDR(targetCfg.price)}</b>`,
      clientMac ? `MAC      : <code>${escapeHtml(clientMac)}</code>` : null,
      clientIp ? `IP       : <code>${escapeHtml(clientIp)}</code>` : null,
    ].filter(Boolean);

    const tgRes = await sendTelegramPhotoBuffer({
      token: bot.token,
      chatId: bot.ownerTelegramId,
      buffer: proofBuffer,
      filename: `${orderCode}.${ext}`,
      mimeType: proofFile.type,
      caption: captionLines.join("\n"),
      inlineKeyboard: [
        [
          {
            text: "✅ Approve & Kirim Voucher",
            callback_data: `hq:approve:${orderRow.id}`,
          },
          {
            text: "❌ Tolak",
            callback_data: `hq:reject:${orderRow.id}`,
          },
        ],
      ],
    }).catch((err) => {
      console.error("[hotspot-qris] telegram sendPhoto error:", err);
      return null;
    });

    if (tgRes?.ok && tgRes.result?.message_id) {
      await admin
        .from("hotspot_direct_orders")
        .update({
          admin_tg_chat_id: bot.ownerTelegramId,
          admin_tg_message_id: tgRes.result.message_id,
        })
        .eq("id", orderRow.id);
    }
  }

  return NextResponse.json({
    ok: true,
    orderCode: orderRow.order_code,
    status: orderRow.status,
    amount: Number(orderRow.amount),
    profile: orderRow.mikrotik_profile,
    limitUptime: orderRow.limit_uptime,
  });
}
