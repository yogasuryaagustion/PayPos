# Deploy PayPos dengan Docker Compose

Compose menjalankan dua layanan:

- **app** — image Next.js hasil `output: "standalone"`, mendengarkan port 3000 di jaringan internal Docker. Port 3000 tidak dibuka ke host.
- **caddy** — reverse proxy HTTPS otomatis. Caddy membuka port 80 dan 443, mengambil sertifikat TLS untuk domain Anda, lalu meneruskan permintaan ke `app:3000`.

Database tetap memakai proyek Supabase (cloud). Tidak ada database di dalam Compose.

## 1. Prasyarat

- Server Linux dengan Docker Engine dan plugin Docker Compose v2 (`docker compose version`).
- Node.js 20 atau lebih baru di host untuk menjalankan `npm run check:prod` (tidak dipakai container).
- Domain yang record A/AAAA-nya sudah mengarah ke IP server.
- Port 80 dan 443 terbuka di firewall server.
- Repositori PayPos sudah ada di server, misalnya di `/opt/paypos`.

## 2. Siapkan environment

Salin contoh environment lalu isi nilainya:

```bash
cd /opt/paypos
cp .env.production.example .env.production
sudoedit .env.production
```

Wajib diisi:

- `NEXT_PUBLIC_SITE_URL` — origin HTTPS domain produksi, contoh `https://pos.toko.id`.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` — base64 32 byte yang stabil (`openssl rand -base64 32`).
- `SUPABASE_DB_URL`, `SUPABASE_DB_PASSWORD` — untuk skrip backup di host, tidak dipakai container aplikasi.
- `PAYPOS_DOMAIN` — nama domain tanpa `https://` untuk Caddy, contoh `pos.toko.id`. Baris ini sudah ada sebagai komentar di `.env.production.example`; hapus tanda `#` lalu isi nilainya.

Validasi sebelum build:

```bash
npm run check:prod
```

Skrip harus lulus. Jangan commit `.env.production`.

## 3. Build dan jalankan

Compose membaca variabel untuk build dan domain dari `--env-file .env.production`:

```bash
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
```

Cek status dan log:

```bash
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs -f app caddy
```

`app` harus berstatus `healthy` sebelum Caddy mulai. Buka `https://pos.toko.id/login` dan pastikan sertifikat HTTPS aktif. Header HSTS juga harus ada:

```bash
curl -sI https://pos.toko.id/login | grep -i strict-transport-security
```

Saat pertama kali dijalankan, Caddy mengambil sertifikat. Proses ini bisa butuh beberapa detik.

## 4. Perbarui aplikasi

Setiap kali kode berubah:

```bash
git pull
npm run check:prod
docker compose --env-file .env.production up -d --build
```

Build ulang diperlukan bila `NEXT_PUBLIC_*` berubah, karena nilai itu dibekukan saat build. Variabel rahasia (`SUPABASE_SERVICE_ROLE_KEY`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`) dibaca saat container mulai; cukup jalankan `up -d` tanpa build bila hanya nilai itu yang berubah.

## 5. Operasi harian

```bash
# Lihat log.
docker compose --env-file .env.production logs -n 100 app

# Mulai ulang.
docker compose --env-file .env.production restart

# Hentikan tanpa menghapus volume sertifikat.
docker compose --env-file .env.production down
```

Volume `caddy_data` menyimpan sertifikat HTTPS. Jangan hapus volume ini kecuali Anda sengaja ingin mengambil sertifikat baru.

## 6. Peringatan pemilik dan backup

Compose ini hanya menjalankan aplikasi web. Job peringatan Telegram dan backup tetap mengikuti panduan yang sudah ada:

- Peringatan pemilik: [deploy/alerts/README.md](../alerts/README.md) — jalankan lewat timer systemd di host aplikasi.
- Backup dan uji restore: [deploy/backup/README.md](../backup/README.md) — jalankan di host backup terpisah.

Kedua job hanya butuh Node.js atau alat PostgreSQL di host, bukan container aplikasi.

## 7. Keamanan image

- `.dockerignore` mengecualikan semua file `.env*`, `node_modules`, `.next`, `backups`, dan `.git` dari build context. Rahasia tidak ikut ke image.
- Hanya `NEXT_PUBLIC_*` yang dikirim sebagai build arg. `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, dan sandi database diberikan saat container mulai.
- Container aplikasi berjalan sebagai pengguna non-root `nextjs`.
- Port 3000 hanya terbuka di jaringan internal Docker.

## 8. Jika ada masalah

- **`required variable ... is missing`** — jalankan perintah dengan `--env-file .env.production`, dan pastikan `PAYPOS_DOMAIN` sudah ada di file itu.
- **Caddy gagal mengambil sertifikat** — cek DNS domain sudah mengarah ke server dan port 80/443 terbuka. Lihat `docker compose --env-file .env.production logs caddy`.
- **Halaman login terbuka tetapi aksi gagal** — pastikan `NEXT_PUBLIC_SITE_URL` sama dengan domain HTTPS yang dipakai dan `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` tidak berubah. Build ulang bila `NEXT_PUBLIC_*` diubah.
- **Port 80 atau 443 sudah dipakai** — hentikan layanan lain (misalnya Nginx atau Apache) di host, atau ubah pemetaan port Caddy di `docker-compose.yml`.
