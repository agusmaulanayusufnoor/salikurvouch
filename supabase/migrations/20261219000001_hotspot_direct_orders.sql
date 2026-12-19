-- ============================================================
-- SalikurVouch: Hotspot Direct QRIS Orders (Solusi A)
-- Static QRIS DANA Bisnis + Bukti Bayar + Approval Telegram + WA Fonnte
-- ============================================================

CREATE TABLE IF NOT EXISTS public.hotspot_direct_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT NOT NULL UNIQUE,
  server_id UUID NOT NULL DEFAULT public.default_server_id() REFERENCES public.servers(id) ON DELETE CASCADE,
  router_id UUID REFERENCES public.routers(id) ON DELETE SET NULL,
  package_id UUID REFERENCES public.voucher_packages(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.voucher_batches(id) ON DELETE SET NULL,
  voucher_id BIGINT REFERENCES public.vouchers(id) ON DELETE SET NULL,

  customer_phone TEXT NOT NULL,
  mikrotik_profile TEXT NOT NULL DEFAULT '50000',
  limit_uptime TEXT NOT NULL DEFAULT '30d',
  amount NUMERIC(14,2) NOT NULL DEFAULT 50000,
  payment_method TEXT NOT NULL DEFAULT 'qris_static_manual',
  proof_file_path TEXT,

  status TEXT NOT NULL DEFAULT 'waiting_approval' CHECK (
    status IN ('waiting_approval', 'approved', 'rejected')
  ),
  reject_reason TEXT,
  processed_by TEXT,
  processed_at TIMESTAMPTZ,

  voucher_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    voucher_status IN ('pending', 'created', 'failed')
  ),
  voucher_code TEXT,
  voucher_error TEXT,

  wa_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    wa_status IN ('pending', 'sent', 'failed')
  ),
  wa_message_id TEXT,
  wa_error TEXT,

  client_mac TEXT,
  client_ip TEXT,
  login_url TEXT,
  admin_tg_chat_id BIGINT,
  admin_tg_message_id BIGINT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hotspot_direct_orders_server_created
  ON public.hotspot_direct_orders(server_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hotspot_direct_orders_status
  ON public.hotspot_direct_orders(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hotspot_direct_orders_phone
  ON public.hotspot_direct_orders(customer_phone, created_at DESC);

-- Enable RLS (strictly no anonymous direct access; public flows use server-side service_role APIs)
ALTER TABLE public.hotspot_direct_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hotspot_direct_orders_select ON public.hotspot_direct_orders;
CREATE POLICY hotspot_direct_orders_select ON public.hotspot_direct_orders
  FOR SELECT TO authenticated
  USING ((SELECT private.current_admin_role()) IN ('super_admin', 'admin', 'operator'));

DROP POLICY IF EXISTS hotspot_direct_orders_insert ON public.hotspot_direct_orders;
CREATE POLICY hotspot_direct_orders_insert ON public.hotspot_direct_orders
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.current_admin_role()) IN ('super_admin', 'admin', 'operator'));

DROP POLICY IF EXISTS hotspot_direct_orders_update ON public.hotspot_direct_orders;
CREATE POLICY hotspot_direct_orders_update ON public.hotspot_direct_orders
  FOR UPDATE TO authenticated
  USING ((SELECT private.current_admin_role()) IN ('super_admin', 'admin', 'operator'))
  WITH CHECK ((SELECT private.current_admin_role()) IN ('super_admin', 'admin', 'operator'));

DROP POLICY IF EXISTS hotspot_direct_orders_delete ON public.hotspot_direct_orders;
CREATE POLICY hotspot_direct_orders_delete ON public.hotspot_direct_orders
  FOR DELETE TO authenticated
  USING ((SELECT private.current_admin_role()) IN ('super_admin', 'admin'));

-- Explicit Data API grants (matching 20261121000005_grant_role_privileges.sql)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hotspot_direct_orders TO authenticated, service_role;
