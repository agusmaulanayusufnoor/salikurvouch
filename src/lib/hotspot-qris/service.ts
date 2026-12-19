import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDefaultMikroTikAdapter } from "@/lib/mikrotik/adapter";
import { formatIDR } from "@/lib/utils";
import {
  buildVoucherComment,
  formatQuotaLabelMb,
  formatUptimeLabel,
  generateUniqueVouchers,
  mbToBytes,
} from "@/lib/voucher-generator";
import {
  escapeHtml,
  getBotTokenFromSettings,
  sendTelegramMessage,
} from "@/lib/telegram/api";
import {
  buildRejectedWhatsappMessage,
  buildVoucherWhatsappMessage,
  sendFonnteMessage,
} from "@/lib/whatsapp/fonnte";

export interface QrisTargetConfig {
  serverId: string;
  serverSlug: string;
  serverName: string;
  routerId: string | null;
  packageId: string | null;
  packageName: string;
  mikrotikServer: string;
  mikrotikProfile: string;
  limitUptime: string;
  limitDownloadMb: number;
  limitUploadMb: number;
  limitTotalMb: number;
  price: number;
  markup: number;
  charType: string;
  codeLength: number;
  cardColor: string;
  dnsName: string;
}

export interface QrisApprovalResult {
  ok: boolean;
  alreadyProcessed?: boolean;
  message: string;
  orderCode?: string;
  voucherCode?: string | null;
  voucherStatus?: string;
  waStatus?: string;
}

export function buildQrisOrderCode(now = new Date()): string {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `SVQ-${y}${m}${d}-${rand}`;
}

export function sanitizeLoginUrl(raw?: string | null): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getDailyBatchCode(now = new Date()): string {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `QRIS_${y}${m}${d}`;
}

/**
 * Forces lowercase char sets (`3` letters-only or `6` letters+digits or `1` digits-only)
 * because `mikhotspot/login.html` transforms input to lowercase.
 */
function ensureLowercaseCharType(charType?: string | null): string {
  const c = (charType ?? "6").trim();
  if (c === "1" || c === "3" || c === "6") return c;
  if (c === "2" || c === "4") return "3";
  return "6";
}

export async function resolveQrisTargetConfig(
  requestedSlug?: string | null
): Promise<QrisTargetConfig> {
  const admin = createAdminClient();
  const targetSlug =
    (requestedSlug || process.env.HOTSPOT_QRIS_SERVER_SLUG || "server1").trim();
  const targetProfile = (process.env.HOTSPOT_QRIS_PROFILE || "50000").trim();
  const fallbackPrice = Number(process.env.HOTSPOT_QRIS_PRICE || 50000) || 50000;
  const fallbackUptime = (process.env.HOTSPOT_QRIS_UPTIME || "30d").trim();

  const { data: srv } = await admin
    .from("servers")
    .select("id, slug, name, router_id, is_active")
    .eq("slug", targetSlug)
    .maybeSingle();

  if (!srv || !srv.is_active) {
    throw new Error(`Server "${targetSlug}" tidak ditemukan atau nonaktif.`);
  }

  // Prefer active voucher_packages matching target profile (50000)
  const { data: pkgRows } = await admin
    .from("voucher_packages")
    .select("*")
    .eq("server_id", srv.id)
    .eq("mikrotik_profile", targetProfile)
    .eq("is_active", true)
    .order("price", { ascending: false })
    .limit(1);

  const pkg = pkgRows?.[0] ?? null;

  let dnsName = "wifi.salikur.net";
  if (srv.router_id) {
    const { data: routerRow } = await admin
      .from("routers")
      .select("dns_name")
      .eq("id", srv.router_id)
      .maybeSingle();
    if (routerRow?.dns_name) dnsName = routerRow.dns_name;
  }

  return {
    serverId: srv.id,
    serverSlug: srv.slug,
    serverName: srv.name,
    routerId: pkg?.router_id ?? srv.router_id,
    packageId: pkg?.id ?? null,
    packageName: pkg?.name ?? `Voucher ${targetProfile}`,
    mikrotikServer: pkg?.mikrotik_server || "all",
    mikrotikProfile: pkg?.mikrotik_profile || targetProfile,
    limitUptime: pkg?.limit_uptime || fallbackUptime,
    limitDownloadMb: Number(pkg?.limit_download_mb ?? 0),
    limitUploadMb: Number(pkg?.limit_upload_mb ?? 0),
    limitTotalMb: Number(pkg?.limit_total_mb ?? 0),
    price: Number(pkg?.price ?? fallbackPrice) || fallbackPrice,
    markup: Number(pkg?.markup ?? 0),
    charType: ensureLowercaseCharType(pkg?.char_type),
    codeLength: Math.min(Math.max(Number(pkg?.code_length ?? 5), 4), 10),
    cardColor: pkg?.card_color || "#f8cb00",
    dnsName,
  };
}

async function provisionVoucherForOrder(orderId: string): Promise<{
  ok: boolean;
  voucherCode: string | null;
  voucherError: string | null;
  waStatus: "pending" | "sent" | "failed";
  waMessageId: string | null;
  waError: string | null;
  dnsName: string;
}> {
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("hotspot_direct_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) {
    return {
      ok: false,
      voucherCode: null,
      voucherError: "Order tidak ditemukan.",
      waStatus: "failed",
      waMessageId: null,
      waError: "Order tidak ditemukan.",
      dnsName: "wifi.salikur.net",
    };
  }

  const { data: srv } = await admin
    .from("servers")
    .select("slug, name, router_id")
    .eq("id", order.server_id)
    .maybeSingle();

  const targetCfg = await resolveQrisTargetConfig(srv?.slug ?? "server1");
  const routerId = order.router_id ?? targetCfg.routerId;

  // Generate lowercase voucher code matching mikhotspot/login.html
  const [cred] = generateUniqueVouchers({
    quantity: 1,
    length: targetCfg.codeLength,
    charType: targetCfg.charType,
    loginType: "vc",
  });

  const batchCode = getDailyBatchCode();
  const comment = buildVoucherComment({
    seller: `qris_${order.customer_phone.slice(-4)}`,
    price: Number(order.amount),
    batchCode: `${batchCode}_${order.order_code}`,
  });

  let mikrotikApiId = "";
  let dnsName = targetCfg.dnsName;

  try {
    const adapter = await getDefaultMikroTikAdapter(routerId ?? undefined);
    dnsName = adapter.config.dnsName || dnsName;

    mikrotikApiId = await adapter.addHotspotUser({
      server: targetCfg.mikrotikServer || "all",
      name: cred.username,
      password: cred.username,
      profile: order.mikrotik_profile,
      limitUptime:
        order.limit_uptime && order.limit_uptime !== "00:00:00"
          ? order.limit_uptime
          : undefined,
      limitBytesIn: mbToBytes(targetCfg.limitDownloadMb),
      limitBytesOut: mbToBytes(targetCfg.limitUploadMb),
      limitBytesTotal: mbToBytes(targetCfg.limitTotalMb),
      comment,
    });
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : "Gagal terhubung ke MikroTik";
    await admin
      .from("hotspot_direct_orders")
      .update({
        voucher_status: "failed",
        voucher_error: errMsg,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    return {
      ok: false,
      voucherCode: null,
      voucherError: errMsg,
      waStatus: "pending",
      waMessageId: null,
      waError: null,
      dnsName,
    };
  }

  // Upsert / reuse daily voucher batch for QRIS orders
  let batchId: string | null = order.batch_id;
  if (!batchId) {
    const { data: existingBatch } = await admin
      .from("voucher_batches")
      .select("id, quantity")
      .eq("server_id", order.server_id)
      .eq("batch_code", batchCode)
      .maybeSingle();

    if (existingBatch) {
      batchId = existingBatch.id;
      await admin
        .from("voucher_batches")
        .update({ quantity: Number(existingBatch.quantity ?? 0) + 1 })
        .eq("id", existingBatch.id);
    } else {
      const { data: createdBatch } = await admin
        .from("voucher_batches")
        .insert({
          server_id: order.server_id,
          batch_code: batchCode,
          package_id: order.package_id ?? targetCfg.packageId,
          router_id: routerId,
          source: "hotspot_qris",
          package_name: targetCfg.packageName,
          unit_price: Number(order.amount),
          quantity: 1,
          deducted_balance: false,
          telegram_sent: false,
        })
        .select("id")
        .single();
      batchId = createdBatch?.id ?? null;
    }
  }

  let voucherId: number | null = null;
  if (batchId) {
    const { data: voucherRow } = await admin
      .from("vouchers")
      .insert({
        server_id: order.server_id,
        batch_id: batchId,
        package_id: order.package_id ?? targetCfg.packageId,
        mikrotik_api_id: mikrotikApiId || null,
        username: cred.username,
        password: cred.username,
        login_type: "vc",
        profile: order.mikrotik_profile,
        time_limit: order.limit_uptime,
        data_limit_label: formatQuotaLabelMb(targetCfg.limitTotalMb),
        price: Number(order.amount),
        markup: 0,
        net_cost: Number(order.amount),
        dns_name: dnsName,
        card_color: targetCfg.cardColor,
        status: "success",
      })
      .select("id")
      .single();
    voucherId = voucherRow?.id ?? null;
  }

  // Send voucher via WhatsApp Fonnte
  const waMessage = buildVoucherWhatsappMessage({
    serverName: targetCfg.serverName,
    orderCode: order.order_code,
    profile: order.mikrotik_profile,
    uptimeLabel: formatUptimeLabel(order.limit_uptime),
    amount: Number(order.amount),
    voucherCode: cred.username,
    dnsName,
  });

  const waRes = await sendFonnteMessage({
    target: order.customer_phone,
    message: waMessage,
  });

  const waStatus = waRes.ok ? "sent" : "failed";

  await admin
    .from("hotspot_direct_orders")
    .update({
      batch_id: batchId,
      voucher_id: voucherId,
      voucher_status: "created",
      voucher_code: cred.username,
      voucher_error: null,
      wa_status: waStatus,
      wa_message_id: waRes.messageId,
      wa_error: waRes.error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  return {
    ok: true,
    voucherCode: cred.username,
    voucherError: null,
    waStatus,
    waMessageId: waRes.messageId,
    waError: waRes.error,
    dnsName,
  };
}

export async function approveHotspotQrisOrder(params: {
  orderId: string;
  actorLabel: string;
  skipAdminTelegramHistory?: boolean;
}): Promise<QrisApprovalResult> {
  const admin = createAdminClient();

  const { data: claimed, error: claimErr } = await admin
    .from("hotspot_direct_orders")
    .update({
      status: "approved",
      processed_by: params.actorLabel,
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.orderId)
    .eq("status", "waiting_approval")
    .select("*")
    .maybeSingle();

  if (claimErr) {
    return { ok: false, message: claimErr.message };
  }
  if (!claimed) {
    return {
      ok: false,
      alreadyProcessed: true,
      message: "Order sudah diproses sebelumnya.",
    };
  }

  const prov = await provisionVoucherForOrder(claimed.id);

  // Send admin history notification on Telegram
  if (!params.skipAdminTelegramHistory) {
    const bot = await getBotTokenFromSettings(claimed.server_id);
    if (bot?.ownerTelegramId) {
      const lines = [
        `✅ <b>Pembelian Voucher QRIS Disetujui! (${escapeHtml(bot.serverName)})</b>`,
        `Order ID : <code>${escapeHtml(claimed.order_code)}</code>`,
        `No. WA   : <code>${escapeHtml(claimed.customer_phone)}</code>`,
        `Paket    : ${escapeHtml(claimed.mikrotik_profile)} (${escapeHtml(formatUptimeLabel(claimed.limit_uptime))})`,
        `Nominal  : <b>${formatIDR(Number(claimed.amount))}</b>`,
        prov.voucherCode
          ? `Voucher  : <code>${escapeHtml(prov.voucherCode)}</code>`
          : `Voucher  : ❌ Gagal (${escapeHtml(prov.voucherError ?? "unknown")})`,
        `WA Fonnte: ${
          prov.waStatus === "sent"
            ? "✅ Terkirim"
            : prov.waStatus === "failed"
              ? `❌ Gagal (${escapeHtml(prov.waError ?? "unknown")})`
              : "⏳ Pending"
        }`,
        `Diproses : ${escapeHtml(params.actorLabel)}`,
      ];
      await sendTelegramMessage({
        token: bot.token,
        chatId: bot.ownerTelegramId,
        text: lines.join("\n"),
      }).catch(() => {});
    }
  }

  if (!prov.ok) {
    return {
      ok: false,
      orderCode: claimed.order_code,
      voucherStatus: "failed",
      message: `Order disetujui, namun gagal buat voucher MikroTik: ${prov.voucherError}. Gunakan tombol Retry di menu Order QRIS Hotspot.`,
    };
  }

  return {
    ok: true,
    orderCode: claimed.order_code,
    voucherCode: prov.voucherCode,
    voucherStatus: "created",
    waStatus: prov.waStatus,
    message:
      prov.waStatus === "sent"
        ? `Order ${claimed.order_code} disetujui! Voucher ${prov.voucherCode} dibuat & terkirim ke WA.`
        : `Order ${claimed.order_code} disetujui! Voucher ${prov.voucherCode} dibuat, namun WA gagal (${prov.waError}).`,
  };
}

export async function rejectHotspotQrisOrder(params: {
  orderId: string;
  actorLabel: string;
  reason?: string;
}): Promise<QrisApprovalResult> {
  const admin = createAdminClient();

  const { data: claimed, error } = await admin
    .from("hotspot_direct_orders")
    .update({
      status: "rejected",
      reject_reason: params.reason?.trim() || "Bukti pembayaran tidak valid",
      processed_by: params.actorLabel,
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.orderId)
    .eq("status", "waiting_approval")
    .select("*")
    .maybeSingle();

  if (error) return { ok: false, message: error.message };
  if (!claimed) {
    return {
      ok: false,
      alreadyProcessed: true,
      message: "Order sudah diproses sebelumnya.",
    };
  }

  const { data: srv } = await admin
    .from("servers")
    .select("name")
    .eq("id", claimed.server_id)
    .maybeSingle();

  const waRes = await sendFonnteMessage({
    target: claimed.customer_phone,
    message: buildRejectedWhatsappMessage({
      serverName: srv?.name ?? "SalikurNet",
      orderCode: claimed.order_code,
      profile: claimed.mikrotik_profile,
      amount: Number(claimed.amount),
      reason: claimed.reject_reason,
    }),
  });

  const waStatus = waRes.ok ? "sent" : "failed";

  await admin
    .from("hotspot_direct_orders")
    .update({
      wa_status: waStatus,
      wa_message_id: waRes.messageId,
      wa_error: waRes.error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", claimed.id);

  const bot = await getBotTokenFromSettings(claimed.server_id);
  if (bot?.ownerTelegramId) {
    const lines = [
      `❌ <b>Pembelian Voucher QRIS Ditolak (${escapeHtml(bot.serverName)})</b>`,
      `Order ID : <code>${escapeHtml(claimed.order_code)}</code>`,
      `No. WA   : <code>${escapeHtml(claimed.customer_phone)}</code>`,
      `Nominal  : <b>${formatIDR(Number(claimed.amount))}</b>`,
      `Alasan   : ${escapeHtml(claimed.reject_reason || "-")}`,
      `WA Fonnte: ${
        waStatus === "sent"
          ? "✅ Terkirim"
          : `❌ Gagal (${escapeHtml(waRes.error ?? "unknown")})`
      }`,
      `Diproses : ${escapeHtml(params.actorLabel)}`,
    ];
    await sendTelegramMessage({
      token: bot.token,
      chatId: bot.ownerTelegramId,
      text: lines.join("\n"),
    }).catch(() => {});
  }

  return {
    ok: true,
    orderCode: claimed.order_code,
    waStatus,
    message:
      waStatus === "sent"
        ? `Order ${claimed.order_code} ditolak & notif terkirim ke WA pembeli.`
        : `Order ${claimed.order_code} ditolak, namun notif WA gagal (${waRes.error}).`,
  };
}

export async function retryHotspotQrisVoucher(
  orderId: string
): Promise<QrisApprovalResult> {
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("hotspot_direct_orders")
    .select("id, order_code, status, voucher_status, voucher_code")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return { ok: false, message: "Order tidak ditemukan." };
  if (order.status !== "approved") {
    return { ok: false, message: "Order belum disetujui." };
  }
  if (order.voucher_status === "created" && order.voucher_code) {
    return {
      ok: true,
      orderCode: order.order_code,
      voucherCode: order.voucher_code,
      message: `Voucher ${order.voucher_code} sudah berhasil dibuat sebelumnya.`,
    };
  }

  const prov = await provisionVoucherForOrder(order.id);
  if (!prov.ok) {
    return {
      ok: false,
      orderCode: order.order_code,
      voucherStatus: "failed",
      message: `Gagal retry MikroTik: ${prov.voucherError}`,
    };
  }

  return {
    ok: true,
    orderCode: order.order_code,
    voucherCode: prov.voucherCode,
    voucherStatus: "created",
    waStatus: prov.waStatus,
    message: `Voucher ${prov.voucherCode} berhasil dibuat! Status WA: ${prov.waStatus}.`,
  };
}

export async function resendHotspotQrisWhatsapp(
  orderId: string
): Promise<QrisApprovalResult> {
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("hotspot_direct_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return { ok: false, message: "Order tidak ditemukan." };
  if (!order.voucher_code) {
    return {
      ok: false,
      message: "Voucher belum dibuat. Gunakan Retry Generate Voucher terlebih dahulu.",
    };
  }

  const { data: srv } = await admin
    .from("servers")
    .select("slug, name")
    .eq("id", order.server_id)
    .maybeSingle();
  const targetCfg = await resolveQrisTargetConfig(srv?.slug ?? "server1");

  const waMessage = buildVoucherWhatsappMessage({
    serverName: srv?.name ?? targetCfg.serverName,
    orderCode: order.order_code,
    profile: order.mikrotik_profile,
    uptimeLabel: formatUptimeLabel(order.limit_uptime),
    amount: Number(order.amount),
    voucherCode: order.voucher_code,
    dnsName: targetCfg.dnsName,
  });

  const waRes = await sendFonnteMessage({
    target: order.customer_phone,
    message: waMessage,
  });

  await admin
    .from("hotspot_direct_orders")
    .update({
      wa_status: waRes.ok ? "sent" : "failed",
      wa_message_id: waRes.messageId,
      wa_error: waRes.error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  if (!waRes.ok) {
    return {
      ok: false,
      orderCode: order.order_code,
      waStatus: "failed",
      message: `Gagal kirim ulang WA Fonnte: ${waRes.error}`,
    };
  }

  return {
    ok: true,
    orderCode: order.order_code,
    voucherCode: order.voucher_code,
    waStatus: "sent",
    message: `Kode voucher ${order.voucher_code} berhasil dikirim ulang ke WA ${order.customer_phone}.`,
  };
}
