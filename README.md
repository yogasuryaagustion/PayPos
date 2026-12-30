# PayPos

Sistem kasir (POS) dan manajemen penjualan untuk restoran dan kafe.
Dibangun dengan Next.js 16 (App Router), Supabase (Postgres + Auth + Realtime), Tailwind CSS, dan desain Cupertino.

Penjelasan alur kerja sistem dalam bahasa sederhana ada di [docs/ALUR-KERJA.md](docs/ALUR-KERJA.md).

## Fitur

1. **Fondasi** — autentikasi Supabase, peran (admin, manajer, kasir, dapur), izin granular, RLS.
2. **Menu** — kategori, produk, variasi, grup topping, harga.
3. **Kasir** — keranjang, dine-in/takeaway, pesanan, sesi kas, struk cetak otomatis setelah pesanan baru tersimpan dan lunas.
4. **Dapur** — layar pesanan realtime, suara notifikasi pesanan baru, tombol cepat menu habis, status persiapan, pemisahan makanan/minuman.
5. **Inventaris & pembayaran** — bahan baku, resep produk, pergerakan stok otomatis dari pesanan, pembayaran tunai dan QRIS.
6. **Analitik & produksi** — laporan penjualan dan keuangan dengan filter tanggal, rekonsiliasi sesi kas, header keamanan, indeks performa, halaman error, dan panduan deploy.
7. **Pengaturan toko** — nama toko, pajak, biaya layanan, teks struk, dan gambar QRIS toko (izin `settings.manage`).
8. **Refund & audit** — refund pesanan selesai dengan alasan dan izin `orders.refund`, pembatalan beralasan, pemulihan stok, dan jejak audit.
9. **Riwayat audit** — halaman semua pembatalan dan refund dengan filter tanggal dan pencarian nomor pesanan, dipaginasi 100 catatan per halaman dengan filter tetap terbawa (izin `audit.view`).
10. **Keamanan akun** — setiap pengguna dapat mengganti kata sandinya sendiri dengan memverifikasi sandi saat ini. Admin dapat mereset sandi pengguna lain dari menu Pengguna. Akun baru dan akun yang sandinya direset wajib mengganti sandi saat masuk berikutnya.
11. **Diskon & voucher** — voucher persen atau nominal dengan minimal belanja, batas diskon, kuota, dan masa berlaku. Diskon manual memerlukan izin `discounts.approve` dan alasan wajib. Voucher aktif dapat dipakai kasir. Semua diskon tercatat di jejak audit.
12. **Split bill & bayar sebagian** — satu pesanan dapat dibayar dengan beberapa metode (tunai dan QRIS), dibayar sebagian, lalu dilunasi bertahap. Status pembayaran `unpaid`, `partial`, atau `paid`; kelebihan tunai dicatat sebagai kembalian.
13. **Kas shift lengkap** — kas masuk, kas keluar, dan setoran dapat dicatat selama sesi kas berjalan. Uang seharusnya dihitung dari modal awal, penjualan tunai, dan pergerakan kas.
14. **Stok, HPP, dan belanja** — setiap bahan memiliki harga per satuan (HPP). Halaman belanja stok menambah stok dan memperbarui HPP. Stok opname menyesuaikan banyak bahan sekaligus. Dasbor menampilkan peringatan stok menipis.
15. **Laporan lanjutan & ekspor** — margin per menu dari resep × HPP, analisis jam sibuk, ringkasan diskon dan piutang, ringkasan harian pemilik yang dapat dibagikan lewat WhatsApp atau disalin, serta ekspor CSV untuk pesanan, item, dan sesi kas (`/laporan/ekspor`).
16. **Jejak audit diperluas** — mencatat perubahan menu, harga, stok, kas, diskon, voucher, pembayaran, pengguna, dan pengaturan selain pembatalan dan refund.
17. **QRIS dinamis** — admin menempel payload QRIS statis (teks EMVCo dari QRIS toko) di Pengaturan. Aplikasi membuat kode QRIS dinamis yang sudah memuat nominal total tagihan untuk layar kasir, split bill, pelunasan pesanan, dan sisa tagihan di struk. Gambar QRIS statis (PNG, JPG, atau WebP, maksimal 1 MB) tetap bisa diunggah sebagai cadangan. Kode QR dibuat di browser, jadi nominal pelanggan tidak dikirim ke server.
18. **Bahan terbuang & food cost aktual** — catat bahan rusak, kedaluwarsa, tumpah, atau kelebihan porsi dengan pengurangan stok otomatis dan jejak audit. Laporan food cost aktual menambahkan nilai bahan terbuang dan selisih kurang stok opname ke HPP teoretis resep, lengkap dengan food cost % dan ekspor CSV.
19. **Layar kunci PIN & ganti kasir cepat** — kasir dapat membuat PIN 4–6 digit setelah memverifikasi kata sandi akun. Layar kasir terkunci otomatis setelah 5 menit tanpa aktivitas atau lewat tombol **Kunci layar**. Di layar terkunci, kasir membuka layar dengan PIN sendiri atau memilih kasir lain dan memasukkan PIN kasir tujuan untuk memindahkan sesi tablet. PIN salah 5 kali mengunci layar selama 5 menit; PIN disimpan sebagai hash scrypt dan perubahan kasir tercatat di jejak audit.
20. **Biaya operasional & laba bersih sederhana** — catat sewa tempat, gaji, listrik & air, gas, kemasan, perlengkapan, perawatan, promosi, dan biaya lain lewat halaman **Biaya operasional**, lengkap dengan jejak audit dan ekspor CSV. Laporan menambahkan kartu **Laba bersih sederhana** = penjualan bersih − food cost aktual − biaya operasional, beserta rincian per kategori dan ekspor CSV laba bersih.
21. **Peringatan otomatis bahan resep habis** — saat stok bahan aktif yang dipakai resep mencapai nol, sistem otomatis mendeteksi menu aktif yang terdampak. Dasbor, kasir, dapur, dan inventaris menampilkan peringatan bahan habis beserta menu terdampaknya. Di kasir, menu terdampak ditandai **Bahan habis** dan tidak bisa dipesan sampai stok bahan diisi; menu tersedia lagi otomatis setelah stok bertambah.
22. **Peringatan pemilik via Telegram bot** — pemilik menerima ringkasan tutup kasir, peringatan selisih kas di atas batas, refund atau diskon tidak biasa, ringkasan stok menipis harian, dan alarm backup gagal di satu chat Telegram. Ambang batas diatur lewat environment; pesan ganda dicegah dengan tabel `owner_alert_log`. Panduan pemasangan ada di `deploy/alerts/README.md`.

## Persyaratan

- Node.js 20 atau lebih baru
- Proyek Supabase (URL, publishable key, service-role key)

## Persiapan lokal

1. Pasang dependensi:

   ```bash
   npm install
   ```

2. Salin `.env.example` menjadi `.env.local`, lalu isi nilai Supabase dan akun admin awal.

3. Terapkan semua migrasi di `supabase/migrations/` secara berurutan (`0001` sampai `0022`) ke database Supabase.

4. Buat akun administrator pertama:

   ```bash
   node scripts/seed-admin.mjs
   ```

   Skrip membaca `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` dari `.env.local`.

   Jika kata sandi admin lupa, atur ulang dari folder proyek. Skrip ini perlu `SUPABASE_SERVICE_ROLE_KEY` di `.env.local`:

   ```bash
   node scripts/reset-admin-password.mjs
   ```

   Skrip meminta kata sandi baru dua kali tanpa menampilkannya, lalu menandai akun wajib ganti sandi saat masuk berikutnya. Opsi email: `--email=alamat@contoh.id`.

5. Jalankan server pengembangan:

   ```bash
   npm run dev
   ```

   Buka `http://localhost:3000`, lalu masuk dengan akun admin.

## Skrip

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Server pengembangan |
| `npm run build` | Build produksi |
| `npm run start` | Menjalankan hasil build produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run check:prod` | Memeriksa environment produksi dari `.env.production` |
| `npm run backup:db` | Membuat backup logis Supabase ke folder `backups/` (butuh `pg_dump`/`psql`) |
| `npm run backup:job` | Menjalankan backup, salinan luar opsional, dan alarm kegagalan (lihat `deploy/backup/`) |
| `npm run alerts:owner` | Mengirim peringatan pemilik ke Telegram; tambahkan `-- --test` untuk pesan uji (lihat `deploy/alerts/`) |
| `npm run restore:drill` | Menguji restore backup ke PostgreSQL lokal sementara (butuh root + PostgreSQL lokal) |
| `npm run restore:drill:job` | Menguji backup terbaru, menolak backup kedaluwarsa, dan mengirim alarm bila gagal |

## Peran dan akses

- **Admin**: semua izin.
- **Manajer**: semua izin kecuali `users.manage` dan `settings.manage`.
- **Kasir**: dasbor, lihat menu, atur ketersediaan menu, kasir, pesanan, pembayaran.
- **Dapur**: dasbor, lihat menu, atur ketersediaan menu, lihat pesanan, layar dapur.
- Tombol cepat **Menu habis** di layar kasir dan dapur memakai izin `products.availability` (admin, manajer, kasir, dapur). Menu yang ditandai habis tidak tampil di kasir dan tercatat di jejak audit.
- Refund pesanan selesai hanya untuk peran dengan izin `orders.refund` (admin dan manajer).
- Riwayat audit hanya untuk peran dengan izin `audit.view` (admin dan manajer).
- Peringatan pemilik dikirim oleh skrip server dengan service role ke Telegram bot. Tabel `owner_alert_log` tidak bisa dibaca atau ditulis klien aplikasi.
- Kelola voucher memakai izin `discounts.manage` dan persetujuan diskon manual memakai izin `discounts.approve` (admin dan manajer). Kasir tetap dapat memakai voucher aktif.
- Ekspor CSV laporan mengikuti izin `reports.view` (admin dan manajer).
- Pencatatan bahan terbuang memakai izin `inventory.manage` (admin dan manajer). Rekap food cost aktual mengikuti izin `reports.view`.
- Pencatatan dan penghapusan biaya operasional memakai izin `expenses.manage` (admin dan manajer). Tabel `operating_expenses` hanya bisa dibaca klien dengan izin `expenses.manage` atau `reports.view`; perubahan data hanya lewat server action. Laba bersih sederhana dihitung dari penjualan bersih dikurangi food cost aktual dan biaya operasional pada rentang tanggal laporan.
- Peringatan bahan resep habis dihitung otomatis dari bahan aktif berstok nol atau kurang yang dipakai resep menu aktif. Fungsi baca `menu_stock_alerts()` hanya mengembalikan nama menu dan bahan terdampak, dan dipakai semua peran operasional. Pesanan untuk menu terdampak ditolak di server sampai stok bahan tersedia kembali. Tidak ada perubahan status menu yang disimpan; menu kembali tersedia otomatis saat stok bahan diisi.
- Layar kunci PIN, atur PIN, dan ganti kasir cepat memakai izin `pos.use` (admin, manajer, kasir). Tabel `cashier_pins` tidak dapat dibaca atau ditulis langsung oleh klien; hanya server action dengan service role yang mengelola hash PIN. Daftar kasir tujuan ganti cepat hanya memuat akun aktif dengan izin `pos.use` yang sudah mengatur PIN. Reset sandi, penonaktifan akun, atau perubahan peran tanpa `pos.use` menghapus PIN akun tersebut.
- Setiap pengguna aktif dari semua peran dapat membuka `/ganti-sandi` untuk mengganti sandinya sendiri dan wajib memasukkan sandi saat ini.
- Reset sandi pengguna lain hanya untuk peran dengan izin `users.manage` (admin). Pengguna yang direset wajib mengganti sandi sementara saat masuk berikutnya. Akun yang dibuat lewat menu Pengguna juga wajib mengganti sandi saat pertama masuk.

Halaman dilindungi di server (`requirePermission`), dan setiap server action memeriksa izin sebelum menulis data dengan service-role client. Tabel publik memakai RLS untuk baca; tulis hanya lewat server action.

## Keamanan

- RLS aktif di semua tabel publik; tulis dicabut dari peran `authenticated` dan `anon`.
- Server action memvalidasi input dengan Zod dan memeriksa sesi serta izin.
- Service-role key hanya dipakai di server dan tidak pernah diekspos ke browser.
- Header keamanan global diatur di `next.config.ts`: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, dan `Strict-Transport-Security`.
- `x-powered-by` dinonaktifkan.
- Halaman error dan 404 kustom tersedia di `app/error.tsx` dan `app/not-found.tsx`.

## Performa

- Halaman membaca data di Server Component dengan query paralel dan dibungkus `Suspense` (streaming skeleton).
- Indeks database untuk laporan ditambahkan di migrasi `0007` (`orders`, `order_items`, `cash_sessions`, `stock_movements`).
- Halaman laporan membatasi rentang hingga 366 hari dan maksimal 1000 pesanan.
- `lucide-react` dan `recharts` sudah dioptimalkan otomatis oleh Next.js.

## Deploy produksi

Produksi wajib memakai HTTPS. Siapkan environment produksi dari `.env.production.example`, lalu salin menjadi `.env.production` (tidak ikut git) atau isi di panel environment hosting.

Nilai penting:
- `NEXT_PUBLIC_SITE_URL` harus URL HTTPS domain produksi, misalnya `https://pos.toko.id`.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` memakai proyek Supabase produksi.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` diisi base64 32 byte yang stabil. Buat dengan `openssl rand -base64 32`.
- `SUPABASE_DB_URL` dan `SUPABASE_DB_PASSWORD` dipakai skrip backup.

Validasi sebelum build atau deploy:

```bash
npm run check:prod
```

Skrip menolak URL non-HTTPS, localhost, placeholder, service-role key yang sama dengan publishable key, dan kunci enkripsi yang tidak valid.

### Opsi A: Vercel (HTTPS otomatis)

1. Hubungkan repositori ke Vercel (framework terdeteksi otomatis: Next.js).
2. Tambahkan environment variable produksi di Project Settings > Environment Variables: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`.
3. Arahkan domain produksi ke deployment Vercel. Vercel mengurus sertifikat HTTPS otomatis.
4. Jalankan `npm run lint`, `npm run typecheck`, dan `npm run build` sebelum deploy.
5. Setelah live, cek `https://<domain>/login` dan pastikan header HSTS ada.

### Opsi B: Self-host Node.js + Caddy (HTTPS otomatis)

1. Arahkan DNS domain (record A/AAAA) ke server, buka port 80 dan 443, lalu pasang Node.js 20+ dan Caddy.
2. Siapkan `.env.production` di folder aplikasi lalu jalankan `npm run check:prod`.
3. Jalankan `npm ci && npm run build` (Next.js membaca `.env.production` saat build).
4. Jalankan aplikasi di loopback: `npm run start -- -H 127.0.0.1 -p 3000`.
5. Jalankan reverse proxy HTTPS dengan konfigurasi contoh `deploy/Caddyfile`: `PAYPOS_DOMAIN=pos.toko.id caddy run --config deploy/Caddyfile`. Caddy mengambil dan memperpanjang sertifikat HTTPS otomatis serta meneruskan streaming tanpa buffer.
6. Untuk lebih dari satu instance, setel `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` yang sama di semua instance dan siapkan cache bersama.

### Opsi C: Docker Compose (Next.js + Caddy)

Repo menyediakan `Dockerfile`, `.dockerignore`, dan `docker-compose.yml`. Compose menjalankan container aplikasi (Next.js standalone) dan Caddy untuk HTTPS otomatis. Database tetap memakai Supabase.

1. Siapkan `.env.production` seperti di atas, tambahkan `PAYPOS_DOMAIN=pos.toko.id`, lalu jalankan `npm run check:prod`.
2. Arahkan DNS domain ke server dan buka port 80 serta 443.
3. Jalankan `docker compose --env-file .env.production up -d --build`.
4. Cek `docker compose --env-file .env.production ps` dan buka `https://<domain>/login`.

Langkah lengkap, pembaruan, dan pemecahan masalah ada di [deploy/docker/README.md](deploy/docker/README.md).

## Peringatan pemilik (Telegram)

Kanal peringatan yang dipakai adalah Telegram bot karena gratis, sederhana, dan andal untuk toko. Job `scripts/owner-alerts.mjs` berjalan tiap 5 menit lewat timer systemd di server aplikasi dan mengirim pesan ke chat pemilik untuk:

- ringkasan setiap sesi kas yang ditutup,
- selisih kas di atas `OWNER_ALERT_CASH_VARIANCE_RP` (default Rp10.000),
- refund besar atau jumlah refund harian di atas batas,
- diskon manual/voucher di atas batas nominal atau persentase,
- ringkasan stok menipis harian pada `OWNER_ALERT_LOW_STOCK_TIME` WIB,
- alarm backup dan uji restore yang gagal dari host backup dengan bot yang sama.

Pesan ganda dicegah lewat tabel `owner_alert_log` (migrasi `0020`), yang hanya bisa diakses service role. Langkah membuat bot, mengisi ambang batas, memasang timer, dan menghubungkan alarm backup ada di [deploy/alerts/README.md](deploy/alerts/README.md).

## Backup dan pemulihan Supabase

Proyek Supabase saat ini tidak memiliki backup otomatis maupun PITR (daftar backup kosong, PITR nonaktif, dan jadwal backup memerlukan paket berbayar). Pilih salah satu:

- Upgrade paket Supabase ke paket yang menyediakan backup harian/PITR, atau
- Jalankan backup logis mandiri dengan skrip di repo ini dan simpan salinannya di luar server aplikasi. Untuk jadwal otomatis di host terpisah, alarm Telegram/webhook, salinan luar, dan uji restore berkala, ikuti [panduan backup otomatis](deploy/backup/README.md).

### Membuat backup logis

Prasyarat di server Linux/WSL: alat PostgreSQL 17/18 (`pg_dump`, `pg_restore`, `psql`), `SUPABASE_DB_URL` berupa connection string session pooler port `5432` dengan `sslmode=require`, dan `SUPABASE_DB_PASSWORD`.

```bash
# di server Linux (produksi)
ENV_FILE=.env.production bash scripts/backup-supabase.sh

# di Windows lewat WSL Ubuntu (dari Git Bash; sesuaikan path proyek)
wsl.exe -d Ubuntu -- bash -lc "cd /mnt/c/path/ke/paypos && bash scripts/backup-supabase.sh"
```

Hasil di `backups/paypos-YYYYMMDD-HHMMSS/`:
- `public.dump` — skema dan data semua tabel `public`.
- `auth-schema.dump` dan `auth-data.dump` — tabel dan data akun `auth.users` serta `auth.identities`.
- `counts.tsv` — jumlah baris tiap tabel untuk verifikasi restore.
- `manifest.json` — waktu, host sumber, versi `pg_dump`, dan checksum SHA-256.
- `checksums.sha256` — checksum file backup untuk verifikasi sebelum restore.

Folder `backups/` ada di `.gitignore` karena berisi data pelanggan dan hash sandi. Jangan commit, jangan bagikan, dan simpan salinan terenkripsi di lokasi lain (disk terpisah atau object storage). Backup lebih tua dari `BACKUP_RETENTION_DAYS` (default 14 hari) dihapus otomatis.

Untuk jadwal harian otomatis di host backup terpisah, gunakan timer systemd di `deploy/backup/`. Job tersebut menjalankan backup pukul 02.15 WIB, menyalin ke remote `rclone` bila dikonfigurasi, dan mengirim alarm ke Telegram atau webhook bila gagal. Langkah pemasangannya ada di [deploy/backup/README.md](deploy/backup/README.md).

### Uji pemulihan data

Jalankan uji restore secara berkala ke database PostgreSQL lokal sementara. Skrip ini tidak terhubung ke database produksi.

```bash
# di Linux sebagai root dengan PostgreSQL lokal terpasang
bash scripts/restore-backup-drill.sh

# di Windows lewat WSL Ubuntu sebagai root (sesuaikan path proyek)
wsl.exe -d Ubuntu -u root -- bash -lc "cd /mnt/c/path/ke/paypos && bash scripts/restore-backup-drill.sh"

# atau pilih folder backup tertentu
bash scripts/restore-backup-drill.sh backups/paypos-20261225-143801
```

Skrip memeriksa checksum backup, membuat database sementara `paypos_restore_drill`, memulihkan skema dan data, membandingkan jumlah baris setiap tabel dengan `counts.tsv`, lalu menghapus database sementara. Jika checksum tidak cocok atau ada selisih, skrip gagal dengan kode keluar bukan nol.

Uji restore juga dijadwalkan otomatis setiap Minggu pukul 03.30 WIB lewat `paypos-restore-drill.timer` di `deploy/backup/`. Job menolak backup yang lebih tua dari `RESTORE_MAX_BACKUP_AGE_HOURS` (default 36 jam) dan mengirim alarm ke Telegram atau webhook bila restore gagal.

Untuk pemulihan bencana ke proyek Supabase baru: terapkan migrasi `0001`–`0022`, siapkan akun admin, pulihkan `public.dump` dan akun auth dengan bantuan administrator database, lalu jalankan uji restore dan cek aplikasi per peran. Jangan menjalankan restore ke database produksi tanpa persetujuan dan backup terbaru.

### Daftar periksa sebelum produksi

- [ ] Domain produksi mengarah ke aplikasi dan HTTPS aktif (Vercel atau Caddy).
- [ ] Semua migrasi `supabase/migrations/` sudah diterapkan.
- [ ] `.env.production` lengkap dan `npm run check:prod` lulus.
- [ ] `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` diisi dan disimpan aman.
- [ ] Akun admin dibuat dan password default diganti (akun admin baru wajib mengganti sandi saat masuk pertama).
- [ ] `.env.local`, `.env.production`, dan `backups/` tidak masuk repositori.
- [ ] `npm run lint`, `npm run typecheck`, dan `npm run build` lulus.
- [ ] Halaman `/laporan` dapat dibuka admin/manajer dan ditolak untuk kasir/dapur.
- [ ] Backup logis berhasil dibuat dan `restore:drill` lulus.
- [ ] Backup dijadwalkan di host terpisah dan salinannya disimpan di luar server aplikasi.
- [ ] Alarm backup gagal sudah diuji dan diterima di Telegram atau kanal lain.
- [ ] Migrasi `0020` diterapkan, timer peringatan pemilik berjalan, dan pesan uji Telegram diterima.
- [ ] Aplikasi diakses lewat HTTPS sehingga header HSTS aktif.
