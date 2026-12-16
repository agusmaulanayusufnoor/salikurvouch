import { createClient } from "@/lib/supabase/server";
import { getActiveServer } from "@/lib/server-context";
import { getDefaultMikroTikAdapter } from "@/lib/mikrotik/adapter";
import { SendVoucherClient } from "./send-client";

export const metadata = {
  title: "Generate & Kirim Voucher",
};

export default async function SendVoucherPage() {
  const [supabase, activeServer] = await Promise.all([
    createClient(),
    getActiveServer(),
  ]);
  const serverId = activeServer?.id ?? "";

  const adapterPromise = getDefaultMikroTikAdapter(
    activeServer?.router_id ?? undefined
  )
    .then(async (adapter) => {
      const [profiles, servers] = await Promise.all([
        adapter.listHotspotProfiles().catch(() => []),
        adapter.listHotspotServers().catch(() => []),
      ]);
      return {
        profiles: profiles.map((p) => p.name).filter(Boolean),
        servers: servers.map((s) => s.name).filter(Boolean),
      };
    })
    .catch(() => ({ profiles: [] as string[], servers: [] as string[] }));

  const [resellersRes, packagesRes, mikrotikMeta] = await Promise.all([
    supabase
      .from("resellers")
      .select("id, telegram_id, username, balance")
      .eq("server_id", serverId)
      .eq("status", "active")
      .order("username", { ascending: true }),
    supabase
      .from("voucher_packages")
      .select(
        "id, name, mode, price, markup, mikrotik_server, mikrotik_profile, limit_uptime, limit_total_mb, card_color"
      )
      .eq("server_id", serverId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("price", { ascending: true }),
    adapterPromise,
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">
          Generate &amp; Kirim Voucher Hotspot
        </h2>
        <p className="text-sm text-muted-foreground">
          Buat voucher satuan maupun batch (1–100), kirim otomatis ke Telegram
          reseller, dan cetak kartu PDF A4.
        </p>
      </div>

      <SendVoucherClient
        resellers={(resellersRes.data ?? []).map((r) => ({
          ...r,
          balance: Number(r.balance),
        }))}
        packages={(packagesRes.data ?? []).map((p) => ({
          ...p,
          price: Number(p.price),
          markup: Number(p.markup),
          mikrotik_server: p.mikrotik_server || "all",
          limit_uptime: p.limit_uptime ?? "00:00:00",
          card_color: p.card_color || "#20a8d8",
        }))}
        mikrotikProfiles={mikrotikMeta.profiles}
        mikrotikServers={mikrotikMeta.servers}
      />
    </div>
  );
}
