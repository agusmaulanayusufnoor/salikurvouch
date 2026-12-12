"use client";

import { Printer, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function VoucherPrintToolbar({
  title,
  subtitle,
  count,
  pageCount,
  backHref = "/vouchers/batches",
  backLabel = "Kembali ke Batch",
  showQr,
  onToggleQr,
}: {
  title: string;
  subtitle?: string;
  count: number;
  pageCount: number;
  backHref?: string;
  backLabel?: string;
  showQr?: boolean;
  onToggleQr?: (next: boolean) => void;
}) {
  return (
    <div className="print:hidden sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3 shadow-xs">
      <div className="flex items-center gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href={backHref}>
            <ArrowLeft className="size-4" />
            {backLabel}
          </Link>
        </Button>
        <div>
          <p className="font-mono text-sm font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">
            {count} kartu voucher • {Math.max(1, pageCount)} halaman A4 Portrait
            (5 kolom × 10 baris, maks. 50/halaman)
            {subtitle ? ` • ${subtitle}` : ""}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {onToggleQr ? (
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 select-none">
            <input
              type="checkbox"
              checked={Boolean(showQr)}
              onChange={(e) => onToggleQr(e.target.checked)}
              className="size-3.5 accent-sky-600"
            />
            Tampilkan QR Code
          </label>
        ) : null}

        <Button size="sm" onClick={() => window.print()} disabled={count === 0}>
          <Printer className="size-4" />
          Cetak / Simpan PDF (A4)
        </Button>
      </div>
    </div>
  );
}
