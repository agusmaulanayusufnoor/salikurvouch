# PRD v3.0 — Pembelian Voucher Otomatis QRIS DANA Bisnis & WA Fonnte dari Login Page MikroTik (`mikhotspot`)

**Status:** Revisi Final (Menunggu Konfirmasi Mulai Implementasi)  
**Tanggal:** 19 Desember 2026  
**Target Server:** `SalikurNet` (`slug: server1`, Router `167.99.68.60:11224`, DNS Hotspot `wifi.salikur.net`)  
**Folder Login Page:** `../mikhotspot`  
**Panel & Backend:** `SalikurVouch` (`https://app.salikur.net` — Next.js App Router + Supabase)  
**Paket Dijual:** **Khusus Profil `50000` — Rp 50.000 (Aktif 30 Hari, mengikuti setting `voucher_packages`)**  
**Metode Pembayaran:** **QRIS DANA Bisnis Statis + Upload Bukti Bayar** *(opsional upgrade ke DANA SNAP BI API di fase berikutnya)*  
**Mekanisme Approval:** **Konfirmasi Admin via Bot Telegram** (tombol `✅ Approve & Kirim Voucher` / `❌ Tolak` + auto-destroy pesan setelah diklik)  
**WhatsApp Gateway:** Fonnte (`https://api.fonnte.com/send`)

---

## 1. Tujuan & Ringkasan Fitur (Revisi Sesuai Keputusan Owner)

Memungkinkan pelanggan WiFi yang belum memiliki voucher untuk membeli **1 paket voucher (profil `50000` / 30 Hari / Rp 50.000)** menggunakan **QRIS DANA Bisnis** yang sudah dimiliki dari halaman login hotspot MikroTik (`mikhotspot/login.html`):

1. Pelanggan membuka login page MikroTik → klik tombol **Beli Voucher 30 Hari — Rp 50.000 (QRIS)**.
2. Pelanggan diarahkan ke halaman checkout ringan `https://app.salikur.net/beli-voucher` (ter-whitelist di Walled Garden MikroTik).
3. Halaman menampilkan **gambar QRIS DANA Bisnis** + tombol **Download QRIS**, form **input Nomor WhatsApp**, dan **upload foto bukti berhasil bayar**.
4. Pelanggan mentransfer **Rp 50.000** ke QRIS DANA Bisnis → upload bukti bayar → klik **Kirim Bukti Pembayaran**.
5. Sistem menyimpan order (`status = waiting_approval`) ke Supabase & **langsung mengirim foto bukti bayar ke Bot Telegram Admin** lengkap dengan tombol **`✅ Approve & Kirim Voucher`** dan **`❌ Tolak`** (sama persis seperti alur *Permintaan Deposit Baru*).
6. Saat admin mengklik **`✅ Approve & Kirim Voucher`** (di Telegram atau di panel web `/vouchers/qris-orders`):
   - **Klaim atomik anti double-click** + **pesan prompt & tombol di Telegram admin langsung dihapus (destroy)**.
   - Sistem **otomatis mengenerate 1 kode voucher** di MikroTik **`SalikurNet :11224`** mengikuti setting paket **`50000` (30 hari)** yang sudah ada di tabel `voucher_packages`.
   - Kode voucher **langsung tampil di halaman checkout pelanggan** (via auto-polling) lengkap dengan tombol **Salin Kode** dan **Login Internet Sekarang**.
   - Kode voucher **otomatis dikirim ke WhatsApp pelanggan** melalui **Fonnte**.
   - Admin menerima **pesan riwayat `✅ Pembelian Voucher Disetujui!`** di Telegram.
   - Seluruh riwayat pembelian, foto bukti, status approval, status MikroTik, status WA, dan kode voucher **tersimpan di Supabase** dan tampil di menu baru **Order QRIS Hotspot** pada dashboard **SalikurVouch**.

> **Catatan Jalur Cepat:**  
> Dengan mekanisme upload bukti + approval admin di Telegram, fitur ini **tidak perlu menunggu approval DANA Developer / Enterprise SNAP BI API** — bisa langsung memakai **gambar QRIS DANA Bisnis yang sudah ada hari ini**. Bagian panduan pendaftaran DANA SNAP BI API tetap disimpan di Bagian 4 sebagai referensi jika suatu saat ingin upgrade ke verifikasi otomatis tanpa klik Approve.

---

## 2. Temuan Penting dari Audit `mikhotspot` & `salikurvouch`

1. **Format Kode Voucher (`mikhotspot/login.html`)**:
   - Form login memakai `style="text-transform: lowercase" onkeyup="this.value = this.value.toLowerCase();"` dan catatan *"masukan kode voucher huruf kecil semua"*.
   - **Wajib**: generator voucher untuk order QRIS menggunakan mode `vc` (username = password) dengan **huruf kecil + angka** (`char_type: "6"`, tanpa huruf kapital).
2. **Keamanan & Walled Garden Captive Portal**:
   - File `mikhotspot/login.html` hanya berisi HTML statis di router. **Dilarang** menyimpan API key DANA, Private Key RSA, atau token Fonnte di dalam folder `mikhotspot`.
   - Seluruh komunikasi ke DANA Bisnis, Fonnte, MikroTik `:11224`, dan Supabase dilakukan dari **backend SalikurVouch (`https://app.salikur.net`)**.
   - Agar pelanggan yang belum login bisa membuka halaman pembelian, domain backend harus dimasukkan ke **MikroTik Hotspot Walled Garden**.
3. **Kesiapan Infrastruktur `salikurvouch`**:
   - Library `qrcode` sudah terpasang → QRIS string dari DANA dapat dirender menjadi gambar PNG/DataURL **lokal di server** (tanpa ketergantungan API eksternal).
   - Enkripsi AES-256-GCM sudah tersedia di `src/lib/crypto.ts` → kredensial sensitif (token Fonnte, secret DANA) aman disimpan terenkripsi atau di Environment Variables Vercel.
   - Multi-server adapter (`getDefaultMikroTikAdapter`) sudah mendukung pemilihan router spesifik (`SalikurNet :11224`).

---

## 3. Arsitektur Alur End-to-End

```mermaid
sequenceDiagram
    actor User as Pelanggan WiFi
    participant MK as MikroTik Hotspot (login.html)
    participant Web as SalikurVouch (/beli-voucher & API)
    participant DB as Supabase (Postgres + Storage)
    participant TG as Bot Telegram Admin
    participant WA as WA Gateway Fonnte

    User->>MK: Connect WiFi -> buka login.html
    MK->>User: Tampil form voucher + tombol "Beli Voucher Rp 50.000 (QRIS)"
    User->>Web: Buka /beli-voucher?server=server1&mac=...&ip=...&login=...
    Web-->>User: Tampil QRIS DANA Bisnis + form No. WA + upload bukti bayar
    User->>Web: Upload bukti bayar + No. WA -> klik "Kirim Bukti Pembayaran"
    Web->>DB: Upload bukti ke Supabase Storage + insert hotspot_direct_orders (waiting_approval)
    Web->>TG: Kirim foto bukti bayar + tombol [Approve & Kirim Voucher] / [Tolak]
    Web-->>User: Tampil status "Menunggu konfirmasi admin..." (auto-polling tiap 3-4 dtk)

    TG->>Web: Admin klik [Approve & Kirim Voucher]
    Web->>DB: Claim atomik waiting_approval -> approved (anti double-voucher)
    Web->>TG: Hapus (destroy) pesan prompt tombol approve/tolak
    Web->>MK: addHotspotUser sesuai setting voucher_packages (profile 50000 / 30d)
    MK-->>Web: mikrotik_api_id
    Web->>DB: Simpan voucher_batches, vouchers (source=hotspot_qris) & update order
    Web->>WA: POST https://api.fonnte.com/send (kode voucher ke No. WA pelanggan)
    WA-->>Web: status sent / failed
    Web->>DB: Update wa_status & wa_response
    Web->>TG: Kirim riwayat "Pembelian Voucher Disetujui!" ke admin

    Web-->>User: Polling mendeteksi approved + created -> tampilkan Kode Voucher & tombol "Login Sekarang"
```

---

## 4. Panduan Step-by-Step: Menghubungkan API DANA Bisnis (QRIS Dinamis)

> **Catatan Penting Bisnis:**  
> Akun **DANA Bisnis** biasa (aplikasi HP dengan QRIS statis) **tidak memiliki API webhook otomatis**. Untuk deteksi pembayaran otomatis & real-time, Anda perlu mengaktifkan **DANA Merchant / Enterprise API (SNAP BI — QRIS MPM Dinamis)**.

### Langkah 4.1 — Persiapan & Pendaftaran Akun
1. Pastikan akun **DANA Bisnis** sudah terverifikasi KYC (atas nama usaha / pribadi sesuai ketentuan).
2. Siapkan dokumen pendukung yang biasanya diminta tim onboarding DANA:
   - KTP pemilik & foto selfie
   - Rekening bank / DANA Bisnis tujuan settlement
   - NIB / dokumen usaha (jika diminta)
   - URL aplikasi aktif: `https://app.salikur.net`
3. Daftar / login ke **DANA Merchant Portal / Developer Portal** (`https://dashboard.dana.id`) dan aktifkan layanan **QRIS MPM (Merchant Presented Mode) — Dynamic QR / SNAP BI**.

### Langkah 4.2 — Generate Pasangan Kunci RSA-2048 (Wajib untuk Signature SNAP)
Di terminal Mac Anda (jangan commit file `.pem` ke Git!):
```bash
# 1. Buat Private Key (disimpan rahasia di Vercel Env Var)
openssl genrsa -out dana_private.pem 2048

# 2. Ekstrak Public Key (di-upload ke Dashboard DANA Developer)
openssl rsa -in dana_private.pem -pubout -out dana_public.pem
```
- Upload isi **`dana_public.pem`** ke menu **Integration / API Keys → Merchant Public Key** di Dashboard DANA.
- Simpan **DANA Public Key** (yang diberikan oleh DANA) untuk memverifikasi signature webhook masuk.

### Langkah 4.3 — Kumpulkan Kredensial & Daftarkan URL Webhook
Dari Dashboard DANA (uji di **Sandbox** dulu sebelum pindah ke **Production**), catat:
- `DANA_ENV`: `sandbox` atau `production`
- `DANA_API_BASE_URL`:
  - Sandbox: `https://api.sandbox.dana.id`
  - Production: `https://api.dana.id` *(sesuaikan dengan dokumentasi kontrak DANA akun Anda)*
- `DANA_CLIENT_ID` (`X-PARTNER-ID`)
- `DANA_CLIENT_SECRET`
- `DANA_MERCHANT_ID`
- `DANA_PRIVATE_KEY` (isi `dana_private.pem` — ubah newline menjadi `\n` saat disimpan di Vercel Env Var)
- `DANA_PUBLIC_KEY` (public key dari DANA untuk verifikasi webhook)

Daftarkan **Payment Notification / Webhook URL** di Dashboard DANA:
```text
https://app.salikur.net/api/payments/dana/webhook
```

### Langkah 4.4 — Implementasi Keamanan & Idempotensi
1. **Generate QRIS**: Server menandatangani request dengan header SNAP (`X-TIMESTAMP`, `X-PARTNER-ID`, `X-EXTERNAL-ID`, `X-SIGNATURE` menggunakan `SHA256withRSA`).
2. **Verifikasi Webhook Masuk**: Tolak request (`401`) jika signature DANA tidak valid atau `amount` tidak sama dengan `50000`.
3. **Anti Double-Voucher (Idempotensi)**: Gunakan klaim atomik di Postgres (`UPDATE hotspot_direct_orders SET payment_status = 'paid' WHERE id = ... AND payment_status = 'pending'`) sehingga jika DANA mengirim webhook 2 kali, hanya **1 voucher** yang dibuat di MikroTik.
4. **Fallback Polling Status**: Jika webhook DANA terlambat, endpoint `GET /api/public/hotspot-orders/[orderCode]` dapat memanggil **DANA Inquiry Status** otomatis (dibatasi maksimal tiap 10 detik per order) agar pelanggan tidak menunggu lama.
5. **Mode Sandbox/Simulator saat Development**: Sediakan flag `DANA_SIMULATOR_ENABLED=true` (khusus preview/dev, mati di produksi) agar alur lengkap (QRIS → klik *Simulasi Bayar* → generate MikroTik → kirim Fonnte → simpan Supabase) dapat dites penuh sebelum kredensial Production DANA disetujui.

---

## 5. Panduan Step-by-Step: Menghubungkan WhatsApp Gateway Fonnte

### Langkah 5.1 — Aktivasi & Koneksi Nomor WhatsApp
1. Daftar / login ke **https://fonnte.com** (dashboard `https://md.fonnte.com`).
2. Pilih paket aktif (Free trial / berbayar sesuai kuota pesan bulanan).
3. Masuk ke menu **Device** → klik **Add Device** → masukkan nomor WhatsApp pengirim (disarankan nomor khusus bot/CS WiFi, bukan nomor pribadi utama).
4. Klik **Connect** → scan QR Code dari HP pengirim melalui **WhatsApp → Perangkat Tertaut (Linked Devices)**.
5. Pastikan status device berubah menjadi **Connected**.

### Langkah 5.2 — Ambil Token & Tambahkan ke Environment Variables
1. Di menu **Device**, klik ikon **Token** pada device yang sudah terhubung → salin tokennya.
2. Tambahkan ke **Vercel Project Settings → Environment Variables** (dan `.env.local` untuk dev):
   - `FONNTE_TOKEN=<token_device_fonnte>`
   - `FONNTE_API_URL=https://api.fonnte.com/send` *(opsional default)*
3. *(Opsional)* Atur **Webhook Fonnte** jika ingin melacak status `delivered`/`read`.

### Langkah 5.3 — Spesifikasi Pengiriman Pesan (Backend Helper `src/lib/whatsapp/fonnte.ts`)
- **Normalisasi Nomor WA**:
  - `0812-3456-7890` → `6281234567890`
  - `+62 812 3456 7890` → `6281234567890`
  - `81234567890` → `6281234567890`
  - Validasi panjang digit: `10–15` digit dimulai `628`.
- **Request ke Fonnte**:
  ```http
  POST https://api.fonnte.com/send
  Authorization: <FONNTE_TOKEN>
  Content-Type: application/x-www-form-urlencoded

  target=6281234567890&message=<pesan_voucher>&countryCode=62
  ```
- **Format Pesan WhatsApp Pelanggan**:
  ```text
  ✅ *Pembayaran QRIS Berhasil!*
  Terima kasih telah membeli voucher WiFi *SalikurNet*.

  Order ID : *SVQ-20261219-8392*
  Paket    : *Voucher 30 Hari (50000)*
  Harga    : *Rp 50.000*

  🔑 *Kode Voucher:* `abc12`
  _(Gunakan huruf kecil semua)_

  🌐 Login langsung:
  http://wifi.salikur.net/login?username=abc12&password=abc12

  Simpan pesan ini sebagai bukti pembelian Anda.
  ```
- **Penanganan Gagal Kirim WA**:
  - Jika Fonnte timeout / device terputus, **voucher tetap tampil di layar checkout** dan **tersimpan di Supabase** dengan `wa_status = 'failed'` + pesan error.
  - Admin bisa klik **Kirim Ulang WA** dari dashboard SalikurVouch setelah Fonnte kembali online.

---

## 6. Konfigurasi MikroTik `SalikurNet :11224` & Integrasi `mikhotspot`

### Langkah 6.1 — Konfigurasi Walled Garden (Wajib!)
Jalankan di Terminal Router MikroTik **`SalikurNet :11224`** agar pelanggan yang belum login dapat membuka halaman checkout `app.salikur.net`:

```routeros
/ip hotspot walled-garden
add dst-host=app.salikur.net comment="SalikurVouch QRIS Checkout"
add dst-host=*.app.salikur.net comment="SalikurVouch Subdomains"
```

> **Catatan Pembayaran dari 1 HP:**  
> Pada halaman checkout QRIS kita sediakan tombol **Download Gambar QRIS** (agar pelanggan bisa mengunggahnya ke aplikasi DANA / m-banking). Jika pelanggan membayar menggunakan 1 HP yang sama (tanpa kuota seluler), pembayaran lewat aplikasi DANA membutuhkan akses internet di HP tersebut (paket data / HP lain yang scan QR di layar). Beri keterangan singkat ini di halaman `/beli-voucher`.

### Langkah 6.2 — Integrasi Minimal di `mikhotspot/login.html`
Tambahkan tombol pembelian tepat di bawah tombol **Masuk** pada [login.html](file:///Users/agusmac/Nextjs/mikhotspot/login.html):

```html
<a
    href="https://app.salikur.net/beli-voucher?server=server1&amp;mac=$(mac-esc)&amp;ip=$(ip)&amp;login=$(link-login-only)"
    style="display:block;text-align:center;margin-top:12px;padding:12px;border-radius:10px;background:#118eea;color:#fff;font-weight:bold;text-decoration:none;"
>
    Beli Voucher 30 Hari — Rp 50.000 (QRIS DANA)
</a>
```

- Tidak ada perubahan berbahaya pada script `doLogin()` / `md5.js`.
- Parameter `mac`, `ip`, dan `login` (`$(link-login-only)`) dikirim aman ke halaman checkout agar setelah bayar sukses, tombol **Login Internet Sekarang** langsung memasukkan pelanggan ke hotspot!

---

## 7. Desain Database Supabase (Migration Baru)

### 7.1 Tabel Baru: `public.hotspot_direct_orders`
Menyimpan riwayat pembelian mandiri via QRIS tanpa mencampur ledger saldo reseller (`wallet_transactions`):

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | ID internal |
| `order_code` | `TEXT UNIQUE NOT NULL` | Kode order publik, mis. `SVQ-20261219-XXXX` |
| `server_id` | `UUID NOT NULL REFERENCES public.servers(id)` | Terkunci ke `SalikurNet` (`server1`) |
| `router_id` | `UUID REFERENCES public.routers(id)` | Router `SalikurNet :11224` |
| `package_id` | `UUID REFERENCES public.voucher_packages(id)` | Paket profil `50000` (30 hari) |
| `batch_id` | `UUID REFERENCES public.voucher_batches(id)` | Link ke arsip batch (`source = 'hotspot_qris'`) |
| `voucher_id` | `UUID REFERENCES public.vouchers(id)` | Link ke baris voucher hasil generate |
| `customer_phone` | `TEXT NOT NULL` | Nomor WA ternormalisasi (`628...`) |
| `mikrotik_profile` | `TEXT NOT NULL DEFAULT '50000'` | Profil hotspot terkunci `50000` |
| `limit_uptime` | `TEXT NOT NULL DEFAULT '30d'` | Masa aktif terkunci `30d` |
| `amount` | `NUMERIC(14,2) NOT NULL DEFAULT 50000` | Nominal pembayaran (`50000`) |
| `payment_provider` | `TEXT NOT NULL DEFAULT 'dana_qris'` | `dana_qris` \| `simulator` |
| `dana_reference_no` | `TEXT` | Nomor referensi dari API DANA |
| `dana_partner_ref` | `TEXT` | Partner reference number (`order_code`) |
| `qr_content` | `TEXT` | String EMV QRIS dari DANA |
| `payment_status` | `TEXT NOT NULL DEFAULT 'pending'` | `pending` \| `paid` \| `expired` \| `failed` |
| `voucher_status` | `TEXT NOT NULL DEFAULT 'pending'` | `pending` \| `created` \| `failed` |
| `voucher_code` | `TEXT` | Kode voucher huruf kecil yang digenerate |
| `voucher_error` | `TEXT` | Pesan error jika MikroTik sempat timeout |
| `wa_status` | `TEXT NOT NULL DEFAULT 'pending'` | `pending` \| `sent` \| `failed` |
| `wa_message_id` | `TEXT` | ID pesan / response ringkas dari Fonnte |
| `wa_error` | `TEXT` | Pesan error jika Fonnte gagal |
| `client_mac` | `TEXT` | MAC address dari `login.html` |
| `client_ip` | `TEXT` | IP hotspot dari `login.html` |
| `login_url` | `TEXT` | URL `$(link-login-only)` yang divalidasi |
| `raw_webhook` | `JSONB` | Payload audit webhook DANA |
| `expires_at` | `TIMESTAMPTZ NOT NULL` | Batas waktu bayar QRIS (15 menit) |
| `paid_at` | `TIMESTAMPTZ` | Waktu pembayaran lunas |
| `created_at` / `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Audit timestamp |

**Index penting:**
- `idx_hotspot_direct_orders_server_created (server_id, created_at DESC)`
- `idx_hotspot_direct_orders_phone (customer_phone)`
- `idx_hotspot_direct_orders_payment_status (payment_status, expires_at)`

**Keamanan RLS (Sesuai Best Practice Supabase):**
- Aktifkan RLS pada `public.hotspot_direct_orders`.
- `SELECT` / `UPDATE` hanya `TO authenticated` dengan peran `('super_admin', 'admin', 'operator')`.
- **Tidak ada** akses publik (`anon`) langsung ke tabel — seluruh proses pelanggan berjalan melalui Next.js API Routes (`service_role` server-only).

### 7.2 Pencatatan Voucher ke Tabel Eksisting
Saat pembayaran `paid` & user MikroTik berhasil dibuat:
- Buat/reuse 1 baris `voucher_batches` harian (mis. `QRIS_20261219`, `source = 'hotspot_qris'`, `deducted_balance = false`).
- Insert 1 baris ke `public.vouchers` agar kode voucher juga otomatis muncul di arsip & riwayat voucher SalikurVouch.

---

## 8. Rencana Endpoint API & Halaman UI di `SalikurVouch`

### 8.1 Halaman Publik (Khusus Pelanggan Hotspot)
- **`GET /beli-voucher`**
  - Desain mobile-first ringan (tanpa sidebar admin, load cepat di captive portal HP).
  - Menampilkan kartu paket tunggal: **WiFi 30 Hari — Profil `50000` — Rp 50.000**.
  - Form input **Nomor WhatsApp** + tombol **Bayar Rp 50.000 dengan QRIS**.
  - State pembayaran: menampilkan **QRIS PNG lokal**, countdown 15 menit, tombol **Download QRIS**, status live *"Menunggu pembayaran..."*.
  - State berhasil: menampilkan **Kode Voucher besar (font monospace huruf kecil)**, tombol **Salin Kode**, tombol **Login Internet Sekarang**, serta status *"Kode juga dikirim ke WhatsApp 0812..."*.
  - State expired/gagal: tombol **Buat QRIS Baru**.

### 8.2 API Routes Baru
| Endpoint | Method | Akses | Fungsi |
|---|---|---|---|
| `/api/public/hotspot-orders` | `POST` | Publik (rate-limited) | Validasi no. WA, kunci paket `50000` / `Rp 50.000` di `SalikurNet :11224`, buat order, generate QRIS DANA |
| `/api/public/hotspot-orders/[orderCode]` | `GET` | Publik (by unguessable code) | Polling status order + fallback DANA Inquiry Status bila masih `pending` |
| `/api/public/hotspot-orders/[orderCode]/simulate-pay` | `POST` | Hanya saat `DANA_SIMULATOR_ENABLED=true` | Simulasi lunas di sandbox/staging |
| `/api/payments/dana/webhook` | `POST` | DANA Bisnis (Signature Verified) | Terima callback `PAID`, klaim atomik, generate MikroTik, simpan DB, kirim Fonnte |
| `/api/admin/hotspot-orders/[id]/retry-voucher` | `POST` | Admin/Staff | Ulangi generate user MikroTik jika `payment_status='paid'` tapi `voucher_status='failed'` |
| `/api/admin/hotspot-orders/[id]/resend-wa` | `POST` | Admin/Staff | Kirim ulang kode voucher ke WA pelanggan via Fonnte |
| `/api/exports/qris-orders` | `GET` | Admin/Staff | Export riwayat order QRIS ke `.xlsx` / `.csv` |

### 8.3 Halaman Riwayat Admin di `SalikurVouch`
- Menu sidebar baru di grup **VOUCHER HOTSPOT**: **`Order QRIS Hotspot`** (`/vouchers/qris-orders`).
- **KPI Cards**: Total Omset QRIS, Order Lunas (`paid`), Menunggu Bayar (`pending`), Perlu Tindakan (MikroTik/WA gagal).
- **Tabel Riwayat**:
  - Kolom: Waktu (WIB), Order ID, No. WhatsApp, Kode Voucher, Paket (`50000 / 30 Hari`), Nominal, Status Bayar, Status MikroTik, Status WA Fonnte, Aksi (`Salin`, `Retry Voucher`, `Kirim Ulang WA`).
  - Filter: Pencarian (Order ID / No. WA / Kode Voucher), Status Bayar, Rentang Tanggal, plus tombol **Export Excel/CSV**.

---

## 9. Daftar Environment Variables Tambahan

```env
# --- Pembelian Voucher QRIS DANA Bisnis ---
HOTSPOT_QRIS_SERVER_SLUG=server1
HOTSPOT_QRIS_PROFILE=50000
HOTSPOT_QRIS_PRICE=50000
HOTSPOT_QRIS_UPTIME=30d

DANA_ENV=sandbox
DANA_API_BASE_URL=https://api.sandbox.dana.id
DANA_CLIENT_ID=
DANA_CLIENT_SECRET=
DANA_MERCHANT_ID=
DANA_PRIVATE_KEY=
DANA_PUBLIC_KEY=
DANA_SIMULATOR_ENABLED=true

# --- WhatsApp Gateway Fonnte ---
FONNTE_TOKEN=
FONNTE_API_URL=https://api.fonnte.com/send
```

---

## 10. Checklist Keamanan & Edge Cases

| Kasus | Solusi |
|---|---|
| Pelanggan mencoba memanipulasi harga (`amount=1000`) dari browser | Server **mengabaikan** harga dari client; `amount`, `profile` (`50000`), `limit_uptime` (`30d`), dan `server_id` (`server1`) dikunci di server. |
| Webhook DANA masuk 2 kali | Klaim atomik `WHERE payment_status = 'pending'` → voucher hanya digenerate **1 kali**. |
| Pembayaran `paid`, tapi router MikroTik `:11224` sedang timeout | Order tetap tercatat `payment_status = 'paid'`, `voucher_status = 'failed'`; tampil notifikasi ke admin Telegram + tombol **Retry Generate Voucher** di `/vouchers/qris-orders`. |
| Pembayaran `paid` & voucher sukses, tapi WA Fonnte gagal | Voucher tetap langsung tampil di layar pelanggan (`wa_status = 'failed'`), dan admin dapat klik **Kirim Ulang WA**. |
| Pelanggan menutup browser sebelum pembayaran selesai | Begitu webhook masuk, kode voucher tetap digenerate & **otomatis dikirim ke WhatsApp pelanggan**. |
| Spam pembuatan order QRIS | Rate-limit per IP & per nomor WA (mis. maks. 3 order `pending` aktif per nomor dalam 15 menit). |

---

## 11. Milestone Implementasi (Setelah PRD Disetujui)

| Tahap | Pekerjaan | Output |
|---|---|---|
| **M1 — Database & Helper** | Migration `hotspot_direct_orders` + RLS + helper Fonnte (`src/lib/whatsapp/fonnte.ts`) + adapter DANA QRIS SNAP + mode Simulator | Siap diuji unit test |
| **M2 — Backend API & Auto-Provisioning** | Endpoint create order, status polling, webhook DANA terverifikasi, generator voucher lowercase ke `SalikurNet :11224`, kirim WA Fonnte, notifikasi Telegram admin | Alur end-to-end jalan di mode Simulator |
| **M3 — Halaman Publik & Dashboard Riwayat** | Halaman mobile-first `/beli-voucher` + menu admin `/vouchers/qris-orders` (filter, retry voucher, resend WA, export) | UI lengkap & responsif |
| **M4 — Integrasi `mikhotspot` & Walled Garden** | Tambah tombol **Beli Voucher Rp 50.000** di `mikhotspot/login.html` + panduan konfigurasi Walled Garden MikroTik | Siap upload ke router |
| **M5 — Go-Live DANA Production & Uji Real** | Isi kredensial Production DANA & `FONNTE_TOKEN` di Vercel, matikan `DANA_SIMULATOR_ENABLED`, uji transaksi real 1× | Sistem live produksi |
