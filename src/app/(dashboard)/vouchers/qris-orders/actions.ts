"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import {
  approveHotspotQrisOrder,
  rejectHotspotQrisOrder,
  resendHotspotQrisWhatsapp,
  retryHotspotQrisVoucher,
  type QrisApprovalResult,
} from "@/lib/hotspot-qris/service";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  clearTelegramMessageButtons,
  deleteTelegramMessage,
  getBotTokenFromSettings,
} from "@/lib/telegram/api";

async function cleanupAdminTelegramPrompt(orderId: string) {
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("hotspot_direct_orders")
    .select("server_id, admin_tg_chat_id, admin_tg_message_id")
    .eq("id", orderId)
    .maybeSingle();

  if (!row?.admin_tg_chat_id || !row.admin_tg_message_id) return;
  const bot = await getBotTokenFromSettings(row.server_id);
  if (!bot) return;

  const delRes = await deleteTelegramMessage({
    token: bot.token,
    chatId: row.admin_tg_chat_id,
    messageId: row.admin_tg_message_id,
  });
  if (!delRes.ok) {
    await clearTelegramMessageButtons({
      token: bot.token,
      chatId: row.admin_tg_chat_id,
      messageId: row.admin_tg_message_id,
    });
  }
}

export async function approveQrisOrderWebAction(
  orderId: string
): Promise<QrisApprovalResult> {
  const staff = await requireStaff();
  const res = await approveHotspotQrisOrder({
    orderId,
    actorLabel: `${staff.username} (Web)`,
  });
  if (res.ok || res.alreadyProcessed) {
    await cleanupAdminTelegramPrompt(orderId).catch(() => {});
  }
  revalidatePath("/vouchers/qris-orders");
  revalidatePath("/vouchers/batches");
  return res;
}

export async function rejectQrisOrderWebAction(
  orderId: string,
  reason?: string
): Promise<QrisApprovalResult> {
  const staff = await requireStaff();
  const res = await rejectHotspotQrisOrder({
    orderId,
    actorLabel: `${staff.username} (Web)`,
    reason,
  });
  if (res.ok || res.alreadyProcessed) {
    await cleanupAdminTelegramPrompt(orderId).catch(() => {});
  }
  revalidatePath("/vouchers/qris-orders");
  return res;
}

export async function retryQrisVoucherWebAction(
  orderId: string
): Promise<QrisApprovalResult> {
  await requireStaff();
  const res = await retryHotspotQrisVoucher(orderId);
  revalidatePath("/vouchers/qris-orders");
  revalidatePath("/vouchers/batches");
  return res;
}

export async function resendQrisWhatsappWebAction(
  orderId: string
): Promise<QrisApprovalResult> {
  await requireStaff();
  const res = await resendHotspotQrisWhatsapp(orderId);
  revalidatePath("/vouchers/qris-orders");
  return res;
}
