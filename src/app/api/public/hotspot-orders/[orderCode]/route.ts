import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildHotspotLoginUrl, formatUptimeLabel } from "@/lib/voucher-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderCode: string }> }
) {
  const { orderCode } = await context.params;
  const cleanCode = orderCode.trim().toUpperCase();
  if (!/^SVQ-\d{8}-[A-F0-9]{6}$/.test(cleanCode)) {
    return NextResponse.json(
      { ok: false, error: "Kode order tidak valid." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("hotspot_direct_orders")
    .select(
      "order_code, server_id, router_id, customer_phone, mikrotik_profile, limit_uptime, amount, status, reject_reason, voucher_status, voucher_code, wa_status, login_url, created_at, processed_at"
    )
    .eq("order_code", cleanCode)
    .maybeSingle();

  if (!order) {
    return NextResponse.json(
      { ok: false, error: "Order tidak ditemukan." },
      { status: 404 }
    );
  }

  let dnsName = "wifi.salikur.net";
  if (order.router_id) {
    const { data: routerRow } = await admin
      .from("routers")
      .select("dns_name")
      .eq("id", order.router_id)
      .maybeSingle();
    if (routerRow?.dns_name) dnsName = routerRow.dns_name;
  }

  let directLoginUrl: string | null = null;
  if (order.voucher_code) {
    if (order.login_url) {
      const sep = order.login_url.includes("?") ? "&" : "?";
      const q = new URLSearchParams({
        username: order.voucher_code,
        password: order.voucher_code,
      });
      directLoginUrl = `${order.login_url}${sep}${q.toString()}`;
    } else {
      directLoginUrl = buildHotspotLoginUrl(
        dnsName,
        order.voucher_code,
        order.voucher_code
      );
    }
  }

  const maskedPhone =
    order.customer_phone.length > 6
      ? `${order.customer_phone.slice(0, 5)}****${order.customer_phone.slice(-3)}`
      : order.customer_phone;

  return NextResponse.json({
    ok: true,
    orderCode: order.order_code,
    phoneMasked: maskedPhone,
    profile: order.mikrotik_profile,
    uptimeLabel: formatUptimeLabel(order.limit_uptime),
    amount: Number(order.amount),
    status: order.status,
    rejectReason: order.reject_reason,
    voucherStatus: order.voucher_status,
    voucherCode: order.status === "approved" ? order.voucher_code : null,
    waStatus: order.wa_status,
    dnsName,
    directLoginUrl,
    createdAt: order.created_at,
    processedAt: order.processed_at,
  });
}
