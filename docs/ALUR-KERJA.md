# Alur Kerja PayPos

Dokumen ini menjelaskan cara PayPos bekerja dari awal sampai akhir dengan bahasa sederhana. Gunakan sebagai bahan penjelasan untuk pemilik, manajer, kasir, dan staf dapur.

## 1. Gambaran singkat

PayPos adalah kasir dan pengelola penjualan untuk restoran dan kafe. Aplikasi berjalan di browser (Next.js), sedangkan data disimpan di Supabase.

Tiga hal yang perlu diketahui:

- **Halaman membaca data** lewat Server Component dengan aturan akses (RLS) Supabase.
- **Semua perubahan data** (buat pesanan, bayar, ubah stok) berjalan lewat server action. Server memeriksa izin pengguna dan menghitung ulang harga, diskon, dan stok. Browser tidak boleh menetapkan harga sendiri.
- **Layar dapur, panel menu habis, dan daftar produk di halaman Menu** memakai Realtime Supabase. Perubahan dari perangkat lain muncul otomatis tanpa muat ulang.

## 2. Peran dan siapa mengerjakan apa

| Peran | Tugas utama |
| --- | --- |
| **Admin** | Semua izin, termasuk pengguna, pengaturan toko, dan reset sandi. |
| **Manajer** | Semua izin kecuali pengguna dan pengaturan toko. Mengelola menu, stok, laporan, diskon, refund, dan biaya. |
| **Kasir** | Membuka dan menutup sesi kas, membuat pesanan, menerima pembayaran, memakai voucher, menandai menu habis. |
| **Dapur** | Melihat pesanan realtime, mengubah status persiapan, menandai menu habis. |

Halaman yang tidak diizinkan tidak tampil di menu, dan server tetap menolak aksesnya.

## 3. Alur utama dari awal sampai akhir

```text
Siapkan data (admin/manajer)
  Menu, harga, resep, bahan, pengaturan, pengguna
        |
        v
Buka sesi kas (kasir)
        |
        v
Buat pesanan di Kasir (kasir)
  Pilih produk -> diskon/voucher -> bayar -> struk
  Stok bahan berkurang otomatis
        |
        v
Pesanan muncul di Dapur (realtime)
  Menunggu -> Diproses -> Siap -> Selesai
        |
        v
Tutup sesi kas (kasir)
  Hitung uang seharusnya, catat uang nyata, lihat selisih
        |
        v
Laporan, biaya operasional, laba bersih (manajer)
```

### Langkah 1 — Masuk ke aplikasi

1. Pengguna membuka `/login` dan memasukkan email serta sandi.
2. Setelah masuk, pengguna melihat Dasbor sesuai perannya.
3. Akun baru dan akun yang sandinya direset wajib mengganti sandi terlebih dahulu.
4. Setiap pengguna dapat mengganti sandinya sendiri di `/ganti-sandi`.

### Langkah 2 — Menyiapkan data toko (sekali di awal, lalu diperbarui bila perlu)

Admin atau manajer menyiapkan:

- **Menu** (`/menu`): kategori, produk, harga dasar, variasi, dan grup topping.
- **Resep produk** (di halaman Inventaris): banyak bahan yang dipakai untuk satu porsi produk.
- **Bahan baku** (`/inventaris`): nama bahan, satuan, stok, stok minimum, dan harga per satuan (HPP).
- **Diskon & voucher** (`/diskon`): voucher persen atau nominal, kuota, dan masa berlaku.
- **Pengaturan** (`/pengaturan`): nama toko, pajak, biaya layanan, teks struk, dan gambar QRIS.
- **Pengguna** (`/pengguna`): akun staf dan perannya.

Setelah resep dan bahan terisi, setiap penjualan dapat mengurangi stok bahan secara otomatis.

### Langkah 3 — Membuka sesi kas

Kasir membuka `/kasir/sesi` dan mencatat modal awal (uang di laci kasir). Selama sesi terbuka, kasir dapat mencatat kas masuk, kas keluar, dan setoran. Pesanan baru hanya bisa dibuat bila ada satu sesi kas yang terbuka.

### Langkah 4 — Membuat pesanan di Kasir

1. Kasir membuka `/kasir`, memilih produk, variasi, dan topping, lalu memasukkan jumlah ke keranjang.
2. Kasir memilih tipe pesanan: **Dine In** (bisa dengan nomor meja) atau **Take Away**.
3. Bila perlu, kasir menambahkan catatan, diskon manual (butuh izin persetujuan dan alasan), atau voucher aktif.
4. Kasir memilih pembayaran:
   - **Tunai** — kembalian dihitung otomatis.
   - **QRIS** — gambar QRIS toko tampil di layar.
   - **Split atau bayar sebagian** — satu pesanan dapat dibayar dengan beberapa metode atau beberapa kali.
5. Status pembayaran menjadi `Belum bayar`, `Dibayar sebagian`, atau `Lunas`.
6. Server menghitung ulang harga dari database, menyimpan pesanan, lalu:
   - mengurangi stok bahan sesuai resep produk,
   - mencatat jejak audit,
   - mengarahkan kasir ke struk (`/kasir/struk/[id]`). Struk pesanan baru yang lunas dicetak otomatis.
7. Pesanan masuk ke layar Dapur secara realtime.

Pesanan ditolak oleh server bila sesi kas belum dibuka, produk nonaktif, atau bahan resepnya habis.

### Langkah 5 — Dapur memproses pesanan

Layar Dapur (`/dapur`) menampilkan pesanan baru tanpa muat ulang, dilengkapi suara notifikasi. Staf dapur menekan tombol status:

`Menunggu` → `Diproses` → `Siap` → `Selesai`

Item dipisahkan menjadi Makanan dan Minuman. Bila bahan habis, dapur atau kasir dapat memakai tombol **Menu habis** untuk menandai menu yang tidak tersedia. Menu tersebut tidak tampil di kasir sampai diaktifkan kembali atau stok bahan diisi.

### Langkah 6 — Pelunasan, pembatalan, dan refund

- **Pelunasan atau pembayaran lanjutan**: dari halaman Pesanan (`/pesanan`), kasir menambah pembayaran sampai status menjadi `Lunas`.
- **Pembatalan**: pesanan yang belum selesai dapat dibatalkan dengan alasan wajib. Stok bahan dikembalikan otomatis.
- **Refund**: hanya untuk pesanan berstatus `Selesai` dan butuh izin `orders.refund` (admin/manajer) serta alasan wajib. Stok bahan dikembalikan otomatis.
- Semua pembatalan, refund, dan perubahan penting tercatat di **Riwayat audit** (`/riwayat-audit`).

### Langkah 7 — Menutup sesi kas

Kasir membuka `/kasir/sesi`. Sistem menghitung uang seharusnya:

> modal awal + penjualan tunai + kas masuk − kas keluar

Kasir menghitung uang nyata di laci dan memasukkannya. Sistem mencatat selisih dan membuat ringkasan sesi. Bila selisih melewati batas, pemilik mendapat peringatan Telegram.

### Langkah 8 — Mengelola stok bahan

Di halaman Inventaris dan turunannya:

- **Belanja stok** (`/inventaris/belanja`): menambah stok bahan dan memperbarui harga per satuan (HPP) dari pembelian terbaru.
- **Stok opname** (`/inventaris/opname`): menyesuaikan jumlah stok beberapa bahan sekaligus setelah penghitungan fisik.
- **Bahan terbuang** (`/inventaris/terbuang`): mencatat bahan rusak, kedaluwarsa, tumpah, atau kelebihan porsi. Stok berkurang dan nilainya dihitung sebagai food cost aktual.
- **Peringatan stok menipis**: tampil di Dasbor saat stok mencapai batas minimum.
- **Bahan resep habis**: bila stok bahan aktif yang dipakai resep mencapai nol, menu terkait otomatis ditandai **Bahan habis** di kasir, dapur, dasbor, dan inventaris. Menu tersedia lagi otomatis setelah stok diisi.

Setiap pergerakan stok tercatat di riwayat stok dan jejak audit.

### Langkah 9 — Laporan dan biaya operasional

Manajer atau admin membuka `/laporan` untuk melihat:

- penjualan dan transaksi per rentang tanggal,
- margin per menu dari resep × HPP,
- jam sibuk,
- ringkasan diskon dan piutang,
- food cost aktual (termasuk bahan terbuang),
- **laba bersih sederhana** = penjualan bersih − food cost aktual − biaya operasional,
- ekspor CSV (pesanan, item, sesi kas, food cost, laba bersih).

Biaya operasional dicatat di `/biaya` (sewa, gaji, listrik, gas, kemasan, promosi, dan lain-lain). Hanya biaya dengan tanggal di dalam rentang laporan yang ikut menghitung laba bersih.

### Langkah 10 — Peringatan otomatis dan backup

- **Telegram pemilik**: job `scripts/owner-alerts.mjs` mengirim ringkasan tutup kasir, selisih kas, refund/diskon tidak biasa, stok menipis harian, dan alarm backup gagal. Pesan ganda dicegah dengan tabel `owner_alert_log`.
- **Backup**: `scripts/backup-supabase.sh` membuat backup logis ke folder `backups/`. Uji restore berkala memakai `scripts/restore-backup-drill.sh`. Jadwal dan alarm diatur lewat timer systemd di `deploy/backup/`.
- **Deploy**: aplikasi dapat dijalankan dengan Vercel, Node.js + Caddy, atau Docker Compose (`README.md` dan `deploy/docker/README.md`).

## 4. Cara data mengalir

| Kejadian | Data yang berubah |
| --- | --- |
| Produk, kategori, variasi, topping diubah | `products`, `categories`, `product_variants`, `modifier_groups`, `modifiers` |
| Pesanan dibuat | `orders`, `order_items`, `order_item_modifiers`, `order_payments`, `stock_movements`, `inventory_items`, audit |
| Status dapur diubah | `orders` (status) |
| Pembayaran ditambah | `order_payments`, `orders` (jumlah bayar dan status bayar) |
| Pesanan dibatalkan atau direfund | `orders`, `order_audit_logs`, `stock_movements`, `inventory_items` |
| Sesi kas dibuka atau ditutup | `cash_sessions`, `cash_movements` |
| Belanja, opname, bahan terbuang | `inventory_items`, `stock_movements`, audit |
| Biaya dicatat | `operating_expenses`, audit |

Tabel publik dilindungi RLS: pengguna hanya bisa membaca data yang diizinkan. Semua penulisan dilakukan server action dengan service role setelah izin diperiksa.

## 5. Pertanyaan yang sering muncul

**Apakah kasir bisa mengubah harga?**
Tidak. Server membaca harga, variasi, topping, dan diskon dari database saat pesanan disimpan.

**Kapan stok bahan berkurang?**
Saat pesanan berhasil dibuat. Stok bertambah kembali saat pesanan dibatalkan atau direfund, dan pengembalian hanya dilakukan sekali.

**Mengapa menu tidak muncul di kasir?**
Menu bisa nonaktif, ditandai habis lewat tombol **Menu habis**, atau bahan resepnya habis. Periksa di halaman Menu dan Inventaris.

**Apakah data langsung terlihat di perangkat lain?**
Perubahan menu, daftar produk, ketersediaan menu, dan pesanan dapur dikirim lewat Realtime. Halaman lain diperbarui saat dibuka atau saat aksi dilakukan.

**Apakah penghapusan produk menghapus riwayat penjualan?**
Tidak. Item pesanan lama tetap tersimpan sebagai riwayat. Yang terhapus hanya produk beserta variasi dan pengaturan toppingnya.

**Di mana melihat siapa mengubah apa?**
Jejak audit ada di `/riwayat-audit`. Pembatalan dan refund juga memiliki catatan alasan dan nama pelaku.

## 6. Istilah

- **HPP** — harga pokok per satuan bahan.
- **Food cost** — biaya bahan makanan; dihitung dari resep × HPP, ditambah bahan terbuang.
- **Sesi kas** — satu periode kerja kasir dari buka sampai tutup kas.
- **Realtime** — pembaruan otomatis dari Supabase tanpa memuat ulang halaman.
- **RLS** — aturan keamanan baris di database yang menentukan data mana yang boleh dibaca pengguna.
- **Server action** — fungsi di server yang dipanggil dari halaman untuk mengubah data dengan aman.
