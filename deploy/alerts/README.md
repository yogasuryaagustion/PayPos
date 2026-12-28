# Peringatan otomatis ke pemilik lewat Telegram

Kanal yang dipilih: **Telegram bot**. Telegram gratis, tidak butuh verifikasi bisnis atau biaya per pesan, dan cukup satu token bot serta satu ID chat. Bot yang sama dipakai untuk alarm backup di host backup.

Job `scripts/owner-alerts.mjs` berjalan tiap 5 menit di server aplikasi, membaca data lewat service role, dan mengirim pesan ke chat pemilik. Peringatan yang dikirim:

- **Ringkasan tutup kasir** — setiap sesi kas ditutup: transaksi, penjualan, tunai/QRIS, modal, kas masuk/keluar/setoran, uang seharusnya, uang fisik, dan selisih.
- **Selisih kas** — bila nilai selisih lebih dari `OWNER_ALERT_CASH_VARIANCE_RP` (default Rp10.000). Isi `0` agar semua selisih dikirim.
- **Refund tidak biasa** — refund dengan nominal minimal `OWNER_ALERT_REFUND_MIN_RP` (default Rp50.000; `0` mematikan aturan nominal), atau jumlah refund hari itu lebih dari `OWNER_ALERT_REFUND_DAILY_COUNT` (default 3; `0` mematikan).
- **Diskon tidak biasa** — diskon manual atau voucher minimal `OWNER_ALERT_DISCOUNT_MIN_RP` (default Rp100.000) atau minimal `OWNER_ALERT_DISCOUNT_PERCENT` persen dari subtotal (default 30%). Isi `0` untuk mematikan masing-masing aturan.
- **Stok menipis** — sekali sehari pada `OWNER_ALERT_LOW_STOCK_TIME` WIB (default `08:00`; kosongkan atau isi `off` untuk mematikan). Berisi bahan aktif yang habis atau stoknya di bawah minimum.
- **Backup gagal** — dikirim langsung oleh `scripts/backup-job.sh` dan `scripts/restore-drill-job.sh` di host backup dengan bot yang sama.

Job memeriksa data 48 jam terakhir (`OWNER_ALERT_LOOKBACK_HOURS`). Tabel `owner_alert_log` mencegah pesan ganda saat job dijalankan ulang. Tabel ini hanya bisa diakses service role.

## 1. Buat bot Telegram

1. Pasang Telegram di ponsel pemilik, lalu buka chat **@BotFather**.
2. Kirim `/newbot`, ikuti perintahnya, dan simpan token bot.
3. Kirim pesan apa saja ke bot baru dari akun pemilik. Buka `https://api.telegram.org/bot<TOKEN>/getUpdates` di browser dan catat `chat.id`. Untuk grup, tambahkan bot ke grup, kirim pesan di grup, lalu ambil ID grup yang biasanya bernilai negatif.
4. Jangan bagikan token bot atau membiarkannya masuk repositori.

## 2. Terapkan migrasi

Terapkan migrasi `supabase/migrations/0020_owner_alerts.sql` ke database Supabase sebelum menjalankan job.

## 3. Siapkan server aplikasi

Contoh untuk Ubuntu/Debian dengan systemd. Repositori ada di `/opt/paypos` dan Node.js 20+ sudah terpasang.

```bash
sudo useradd --system --home-dir /var/lib/paypos-alert --create-home --shell /usr/sbin/nologin paypos-alert
sudo install -d -o root -g paypos-alert -m 750 /etc/paypos
sudo cp /opt/paypos/deploy/alerts/owner-alerts.env.example /etc/paypos/owner-alerts.env
sudo chown root:paypos-alert /etc/paypos/owner-alerts.env
sudo chmod 640 /etc/paypos/owner-alerts.env
sudoedit /etc/paypos/owner-alerts.env
```

Isi `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, dan ambang batas yang diinginkan.

Uji pengiriman:

```bash
sudo -u paypos-alert env ENV_FILE=/etc/paypos/owner-alerts.env \
  node /opt/paypos/scripts/owner-alerts.mjs --test
```

Pasang jadwal tiap 5 menit:

```bash
sudo cp /opt/paypos/deploy/alerts/paypos-owner-alerts.service /etc/systemd/system/
sudo cp /opt/paypos/deploy/alerts/paypos-owner-alerts.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now paypos-owner-alerts.timer

# Jalankan sekali dan cek log.
sudo systemctl start paypos-owner-alerts.service
sudo journalctl -u paypos-owner-alerts.service -n 80 --no-pager
systemctl list-timers 'paypos-*'
```

Jika token atau ID chat kosong, job gagal dengan kode keluar bukan nol agar terlihat di systemd. Saat pertama dipasang, job dapat mengirim data 48 jam terakhir yang belum tercatat di `owner_alert_log`.

## 4. Hubungkan alarm backup ke bot yang sama

Di host backup, ubah `/etc/paypos/backup.env`:

```env
BACKUP_ALERT_WEBHOOK_FORMAT=telegram
TELEGRAM_BOT_TOKEN=<token bot yang sama>
TELEGRAM_CHAT_ID=<chat id pemilik>
```

`BACKUP_ALERT_WEBHOOK_URL` boleh kosong untuk format `telegram`. Uji dengan menjalankan `paypos-backup.service` setelah mengubah sandi database ke nilai salah; pastikan pesan gagal masuk ke Telegram. Kembalikan sandi setelah uji.

Lihat juga [panduan backup](../backup/README.md) dan [README utama](../../README.md).
