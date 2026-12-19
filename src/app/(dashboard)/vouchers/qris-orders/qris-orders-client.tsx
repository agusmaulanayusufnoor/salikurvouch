"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  ImageIcon,
  MessageCircle,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { formatDateTimeID, formatIDR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  approveQrisOrderWebAction,
  rejectQrisOrderWebAction,
  resendQrisWhatsappWebAction,
  retryQrisVoucherWebAction,
} from "./actions";

export interface QrisOrderRow {
  id: string;
  order_code: string;
  customer_phone: string;
  mikrotik_profile: string;
  limit_uptime: string;
  amount: number;
  status: string;
  reject_reason: string | null;
  processed_by: string | null;
  voucher_status: string;
  voucher_code: string | null;
  voucher_error: string | null;
  wa_status: string;
  wa_error: string | null;
  client_mac: string | null;
  client_ip: string | null;
  proof_url: string | null;
  created_at: string;
}

export function QrisOrdersClient({
  rows,
  initialStatus,
  initialQuery,
}: {
  rows: QrisOrderRow[];
  initialStatus: string;
  initialQuery: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [previewRow, setPreviewRow] = useState<QrisOrderRow | null>(null);

  function handleApprove(row: QrisOrderRow) {
    if (
      !confirm(
        `Setujui order ${row.order_code} (${formatIDR(row.amount)}) dan generate voucher profil ${row.mikrotik_profile} ke WA ${row.customer_phone}?`
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await approveQrisOrderWebAction(row.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  function handleReject(row: QrisOrderRow) {
    const reason = prompt("Alasan penolakan:", "Bukti pembayaran tidak valid");
    if (reason === null) return;
    startTransition(async () => {
      const res = await rejectQrisOrderWebAction(row.id, reason);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  function handleRetryVoucher(row: QrisOrderRow) {
    startTransition(async () => {
      const res = await retryQrisVoucherWebAction(row.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  function handleResendWa(row: QrisOrderRow) {
    startTransition(async () => {
      const res = await resendQrisWhatsappWebAction(row.id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Kode ${code} disalin.`);
    } catch {
      toast.error("Gagal menyalin kode.");
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Daftar Order QRIS</CardTitle>
            <CardDescription>
              Menampilkan {rows.length} transaksi terbaru.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href="/beli-voucher" target="_blank" rel="noreferrer">
              <ExternalLink className="size-3.5" />
              Buka Halaman /beli-voucher
            </a>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="grid gap-3 sm:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                name="q"
                defaultValue={initialQuery}
                placeholder="Cari Order ID, No. WA, atau Kode Voucher..."
                className="pl-9"
              />
            </div>
            <Select name="status" defaultValue={initialStatus}>
              <option value="all">Semua Status</option>
              <option value="waiting_approval">Menunggu Approval</option>
              <option value="approved">Disetujui</option>
              <option value="rejected">Ditolak</option>
            </Select>
            <Button type="submit">Filter</Button>
          </form>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Waktu / Order</TableHead>
                <TableHead>No. WA</TableHead>
                <TableHead>Paket / Nominal</TableHead>
                <TableHead>Bukti</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Kode Voucher</TableHead>
                <TableHead>WA Fonnte</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-10 text-center text-muted-foreground"
                  >
                    Belum ada order pembelian voucher QRIS.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">
                      <p className="font-mono font-semibold">{r.order_code}</p>
                      <p className="text-muted-foreground">
                        {formatDateTimeID(r.created_at)}
                      </p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.customer_phone}
                    </TableCell>
                    <TableCell className="text-xs">
                      <p className="font-mono font-semibold">
                        {formatIDR(r.amount)}
                      </p>
                      <p className="text-muted-foreground">
                        {r.mikrotik_profile} • {r.limit_uptime}
                      </p>
                    </TableCell>
                    <TableCell>
                      {r.proof_url ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => setPreviewRow(r)}
                        >
                          <ImageIcon className="size-3.5" />
                          Lihat
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.status === "approved"
                            ? "success"
                            : r.status === "rejected"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {r.status === "waiting_approval"
                          ? "menunggu"
                          : r.status}
                      </Badge>
                      {r.processed_by ? (
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          oleh {r.processed_by}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.voucher_code ? (
                        <button
                          type="button"
                          onClick={() => handleCopyCode(r.voucher_code!)}
                          className="inline-flex items-center gap-1 rounded border bg-muted/40 px-2 py-0.5 font-mono font-bold hover:bg-muted"
                        >
                          {r.voucher_code}
                          <Copy className="size-3" />
                        </button>
                      ) : r.voucher_status === "failed" ? (
                        <Badge variant="destructive">gagal</Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.wa_status === "sent"
                            ? "success"
                            : r.wa_status === "failed"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {r.wa_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {r.status === "waiting_approval" ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={isPending}
                              onClick={() => handleApprove(r)}
                            >
                              <CheckCircle2 className="size-3.5" />
                              Approve
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={isPending}
                              onClick={() => handleReject(r)}
                            >
                              <XCircle className="size-3.5" />
                              Tolak
                            </Button>
                          </>
                        ) : null}
                        {r.status === "approved" &&
                        r.voucher_status === "failed" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={isPending}
                            onClick={() => handleRetryVoucher(r)}
                          >
                            <RefreshCw className="size-3.5" />
                            Retry Voucher
                          </Button>
                        ) : null}
                        {r.voucher_code ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            disabled={isPending}
                            onClick={() => handleResendWa(r)}
                          >
                            <MessageCircle className="size-3.5" />
                            Kirim WA
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(previewRow)}
        onOpenChange={(open) => {
          if (!open) setPreviewRow(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Bukti Pembayaran {previewRow?.order_code}
            </DialogTitle>
          </DialogHeader>
          {previewRow?.proof_url ? (
            <div className="space-y-3 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewRow.proof_url}
                alt={`Bukti ${previewRow.order_code}`}
                className="mx-auto max-h-[65vh] rounded-lg border object-contain"
              />
              <p className="font-mono text-xs text-muted-foreground">
                WA: {previewRow.customer_phone} •{" "}
                {formatIDR(previewRow.amount)}
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
