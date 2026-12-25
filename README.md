# PayPos

Sistem kasir (POS) dan manajemen penjualan untuk restoran dan kafe.
Dibangun dengan Next.js 16 (App Router), Supabase (Postgres + Auth + Realtime), Tailwind CSS, dan desain Cupertino.

## Fitur

1. **Fondasi** — autentikasi Supabase, peran (admin, manajer, kasir, dapur), izin granular, RLS.
2. **Menu** — kategori, produk, variasi, grup topping, harga.
3. **Kasir** — keranjang, dine-in/takeaway, pesanan, sesi kas, struk cetak.
4. **Dapur** — layar pesanan realtime, status persiapan, pemisahan makanan/minuman.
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
17. **QRIS toko** — admin dapat mengunggah gambar QRIS (PNG, JPG, atau WebP, maksimal 1 MB) di Pengaturan. Gambar QRIS tampil di layar kasir pada metode QRIS dan split, serta di struk pesanan yang memiliki pembayaran QRIS.

## Persyaratan

- Node.js 20 atau lebih baru
- Proyek Supabase (URL, publishable key, service-role key)

## Persiapan lokal

1. Pasang dependensi:

   ```bash
   npm install
   ```

2. Salin `.env.example` menjadi `.env.local`, lalu isi nilai Supabase dan akun admin awal.

3. Terapkan semua migrasi di `supabase/migrations/` secara berurutan (`0001` sampai `0014`) ke database Supabase.

4. Buat akun administrator pertama:

   ```bash
   node scripts/seed-admin.mjs
   ```

   Skrip membaca `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` dari `.env.local`.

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

## Peran dan akses

- **Admin**: semua izin.
- **Manajer**: semua izin kecuali `users.manage` dan `settings.manage`.
- **Kasir**: dasbor, lihat menu, kasir, pesanan, pembayaran.
- **Dapur**: dasbor, lihat menu, lihat pesanan, layar dapur.
- Refund pesanan selesai hanya untuk peran dengan izin `orders.refund` (admin dan manajer).
- Riwayat audit hanya untuk peran dengan izin `audit.view` (admin dan manajer).
- Kelola voucher memakai izin `discounts.manage` dan persetujuan diskon manual memakai izin `discounts.approve` (admin dan manajer). Kasir tetap dapat memakai voucher aktif.
- Ekspor CSV laporan mengikuti izin `reports.view` (admin dan manajer).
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

## Deploy

### Vercel

1. Hubungkan repositori ke Vercel (framework terdeteksi otomatis: Next.js).
2. Tambahkan environment variable: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
3. Jalankan `npm run build` secara lokal untuk memastikan build lulus.
4. Deploy. Setelah live, isi `NEXT_PUBLIC_SITE_URL` dengan domain produksi.

### Self-host (Node.js)

1. Jalankan `npm ci && npm run build`.
2. Jalankan `npm run start` di belakang reverse proxy HTTPS (misalnya nginx) dengan buffering streaming dimatikan.
3. Setel environment variable yang sama seperti di atas.
4. Untuk lebih dari satu instance, setel `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` yang sama di semua instance.

### Daftar periksa sebelum produksi

- [ ] Semua migrasi `supabase/migrations/` sudah diterapkan.
- [ ] Akun admin dibuat dan password default diganti (akun admin baru wajib mengganti sandi saat masuk pertama).
- [ ] `.env.local` tidak masuk repositori (sudah di `.gitignore`).
- [ ] `npm run lint`, `npm run typecheck`, dan `npm run build` lulus.
- [ ] Halaman `/laporan` dapat dibuka admin/manajer dan ditolak untuk kasir/dapur.
- [ ] Aplikasi diakses lewat HTTPS sehingga header HSTS aktif.
