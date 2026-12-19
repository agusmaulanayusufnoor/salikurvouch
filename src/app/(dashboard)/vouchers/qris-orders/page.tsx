import { QrCode } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveServer } from "@/lib/server-context";
import { formatIDR } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  QrisOrdersClient,
  type QrisOrderRow,
} from "./qris-orders-client";

export const metadata = {
  title: "Order QRIS Hotspot",
};

export default async function QrisOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const activeServer = await getActiveServer();
  const admin = createAdminClient();

  let query = admin
    .from("hotspot_direct_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (activeServer?.id) {
    query = query.eq("server_id", activeServer.id);
  }
  if (sp.status && sp.status !== "all") {
    query = query.eq("status", sp.status);
  }
  if (sp.q?.trim()) {
    const safeQ = sp.q.trim().replace(/[%_,]/g, "");
    query = query.or(
      `order_code.ilike.%${safeQ}%,customer_phone.ilike.%${safeQ}%,voucher_code.ilike.%${safeQ}%`
    );
  }

  const { data: rowsData } = await query;
  const rawRows = rowsData ?? [];

  // Generate short-lived signed URLs for proof screenshots
  const rows: QrisOrderRow[] = await Promise.all(
    rawRows.map(async (r) => {
      let proofUrl: string | null = null;
      if (r.proof_file_path) {
        const { data: signed } = await admin.storage
          .from("deposit-proofs")
          .createSignedUrl(r.proof_file_path, 3600);
        proofUrl = signed?.signedUrl ?? null;
      }
      return {
        id: r.id,
        order_code: r.order_code,
        customer_phone: r.customer_phone,
        mikrotik_profile: r.mikrotik_profile,
        limit_uptime: r.limit_uptime,
        amount: Number(r.amount),
        status: r.status,
        reject_reason: r.reject_reason,
        processed_by: r.processed_by,
        voucher_status: r.voucher_status,
        voucher_code: r.voucher_code,
        voucher_error: r.voucher_error,
        wa_status: r.wa_status,
        wa_error: r.wa_error,
        client_mac: r.client_mac,
        client_ip: r.client_ip,
        proof_url: proofUrl,
        created_at: r.created_at,
      };
    })
  );

  const waitingCount = rows.filter((r) => r.status === "waiting_approval").length;
  const approvedRows = rows.filter((r) => r.status === "approved");
  const totalRevenue = approvedRows.reduce((s, r) => s + r.amount, 0);
  const issueCount = approvedRows.filter(
    (r) => r.voucher_status === "failed" || r.wa_status === "failed"
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <QrCode className="size-6 text-primary" />
          Order QRIS Hotspot
        </h2>
        <p className="text-sm text-muted-foreground">
          Riwayat pembelian voucher otomatis via QRIS Statis DANA Bisnis
          (Salikur, Konter) dari halaman login hotspot{" "}
          <code className="font-mono">/beli-voucher</code>.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Omset QRIS Disetujui
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-2xl font-bold text-emerald-600">
              {formatIDR(totalRevenue)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Menunggu Approval
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">
              {waitingCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Voucher Disetujui
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{approvedRows.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Gagal MikroTik / WA
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">
              {issueCount}
            </div>
          </CardContent>
        </Card>
      </div>

      <QrisOrdersClient
        rows={rows}
        initialStatus={sp.status ?? "all"}
        initialQuery={sp.q ?? ""}
      />
    </div>
  );
}
