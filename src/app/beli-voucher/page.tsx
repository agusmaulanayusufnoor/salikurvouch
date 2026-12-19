import { resolveQrisTargetConfig } from "@/lib/hotspot-qris/service";
import { formatUptimeLabel } from "@/lib/voucher-generator";
import { BeliVoucherClient } from "./checkout-client";

export const metadata = {
  title: "Beli Voucher WiFi 30 Hari (QRIS) — SalikurNet",
};

export const dynamic = "force-dynamic";

export default async function BeliVoucherPage({
  searchParams,
}: {
  searchParams: Promise<{
    server?: string;
    mac?: string;
    ip?: string;
    login?: string;
    order?: string;
  }>;
}) {
  const sp = await searchParams;
  let serverName = "SalikurNet";
  let serverSlug = sp.server || "server1";
  let profile = "50000";
  let price = 50000;
  let uptimeLabel = "30 Hari";
  let dnsName = "wifi.salikur.net";
  let configError: string | null = null;

  try {
    const cfg = await resolveQrisTargetConfig(sp.server || null);
    serverName = cfg.serverName;
    serverSlug = cfg.serverSlug;
    profile = cfg.mikrotikProfile;
    price = cfg.price;
    uptimeLabel = formatUptimeLabel(cfg.limitUptime);
    dnsName = cfg.dnsName;
  } catch (err) {
    configError =
      err instanceof Error
        ? err.message
        : "Konfigurasi pembelian voucher sedang tidak tersedia.";
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100">
      <div className="mx-auto w-full max-w-md space-y-4">
        <header className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-round.png"
            alt={serverName}
            width={64}
            height={64}
            className="mx-auto mb-2 size-16 rounded-full ring-2 ring-cyan-400/40"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">
            Beli Voucher WiFi {serverName}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Scan QRIS DANA Bisnis, upload bukti bayar, kode voucher langsung
            tampil &amp; dikirim ke WhatsApp Anda.
          </p>
        </header>

        {configError ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-center text-sm text-rose-200">
            {configError}
          </div>
        ) : (
          <BeliVoucherClient
            serverSlug={serverSlug}
            serverName={serverName}
            profile={profile}
            price={price}
            uptimeLabel={uptimeLabel}
            dnsName={dnsName}
            clientMac={sp.mac ?? ""}
            clientIp={sp.ip ?? ""}
            loginUrl={sp.login ?? ""}
            initialOrderCode={sp.order ?? ""}
          />
        )}
      </div>
    </main>
  );
}
