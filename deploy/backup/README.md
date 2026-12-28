# Backup otomatis PayPos di host terpisah

Jalankan backup di host Linux yang terpisah dari server aplikasi. Host ini hanya butuh salinan repositori (folder `scripts/`), alat klien PostgreSQL, dan `rclone` bila memakai salinan luar. Jangan menaruh `SUPABASE_SERVICE_ROLE_KEY` atau `.env.production` aplikasi di host backup.

Alur job:

1. `paypos-backup.timer` menjalankan `paypos-backup.service` setiap hari pukul 02.15 WIB.
2. `scripts/backup-job.sh` membuat backup logis lewat `scripts/backup-supabase.sh`, lalu menyalinnya ke remote `rclone` bila `BACKUP_OFFSITE_REMOTE` diisi.
3. Bila backup, salinan luar, atau verifikasinya gagal, job mengirim alarm ke Telegram atau webhook dan keluar dengan kode bukan nol.
4. `paypos-restore-drill.timer` menjalankan `paypos-restore-drill.service` setiap Minggu pukul 03.30 WIB. Job ini memilih backup lokal terbaru, menolak backup yang lebih tua dari `RESTORE_MAX_BACKUP_AGE_HOURS`, memeriksa checksum, memulihkan ke database lokal sementara, membandingkan jumlah baris, lalu menghapus database sementara. Kegagalan juga mengirim alarm.

## 1. Siapkan host backup

Contoh untuk Ubuntu/Debian dengan systemd:

```bash
# Alat yang dibutuhkan. Versi klien PostgreSQL harus >= versi server Supabase.
sudo apt install postgresql-client rclone curl

# Pengguna khusus backup.
sudo useradd --system --home-dir /var/lib/paypos-backup --create-home --shell /usr/sbin/nologin paypos-backup

# Folder backup lokal dan folder konfigurasi.
sudo install -d -o paypos-backup -g paypos-backup -m 700 /var/backups/paypos
sudo install -d -o root -g paypos-backup -m 750 /etc/paypos

# Salin repositori (paling sedikit folder scripts/) ke /opt/paypos.
sudo git clone <URL-REPO-PAYPOS> /opt/paypos
```

Untuk uji restore otomatis, pasang juga PostgreSQL lokal di host backup. Skrip restore memakai `runuser -u postgres`, `psql`, dan `pg_restore`, lalu membuat database sementara `paypos_restore_drill`.

## 2. Isi konfigurasi dan alarm

```bash
sudo cp /opt/paypos/deploy/backup/backup.env.example /etc/paypos/backup.env
sudo chown root:paypos-backup /etc/paypos/backup.env
sudo chmod 640 /etc/paypos/backup.env
sudoedit /etc/paypos/backup.env
```

Isi minimal: `SUPABASE_DB_URL` dan `SUPABASE_DB_PASSWORD`. Untuk alarm, isi salah satu kanal di bawah.

Format alarm (`BACKUP_ALERT_WEBHOOK_FORMAT`):

- `telegram` (disarankan): isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` dengan bot yang sama seperti peringatan pemilik. `BACKUP_ALERT_WEBHOOK_URL` boleh kosong. Cara membuat bot ada di [panduan peringatan pemilik](../alerts/README.md).
- `json` (default): objek JSON ke `BACKUP_ALERT_WEBHOOK_URL`, berisi `event`, `title`, `message`, `host`, dan `time`.
- `slack`: JSON Slack incoming webhook (`{"text": ...}`).
- `discord`: JSON Discord webhook (`{"content": ...}`).
- `ntfy`: teks biasa dengan header `Title`; isi `BACKUP_ALERT_WEBHOOK_URL` dengan topik ntfy, misalnya `https://ntfy.sh/topik-rahasia-anda`.

Alarm berisi nama job, tahap yang gagal, kode keluar, nama host, dan waktu UTC. Alarm tidak berisi data pelanggan atau kata sandi. Bila kanal alarm belum diatur, kegagalan hanya tercatat di journal systemd dan unit ditandai gagal.

## 3. Salinan luar dengan rclone (opsional, disarankan)

Buat remote rclone untuk penyimpanan di luar host backup, misalnya S3, Backblaze B2, atau Google Drive:

```bash
sudo -u paypos-backup rclone config --config /etc/paypos/rclone.conf
sudo chown paypos-backup:paypos-backup /etc/paypos/rclone.conf
sudo chmod 600 /etc/paypos/rclone.conf
```

Atur `BACKUP_OFFSITE_REMOTE` ke path khusus PayPos, misalnya `s3:paypos-backups`. Job akan:

- menyalin folder backup baru ke `<remote>/paypos-YYYYMMDD-HHMMSS`,
- memeriksa salinan dengan `rclone check`,
- menghapus file di path itu yang lebih tua dari `BACKUP_RETENTION_DAYS` dengan pola `paypos-*/**`.

Karena pembersihan menghapus file lama di dalam path remote, jangan pakai path yang juga dipakai data lain.

## 4. Pasang jadwal systemd

```bash
sudo cp /opt/paypos/deploy/backup/paypos-backup.service /etc/systemd/system/
sudo cp /opt/paypos/deploy/backup/paypos-backup.timer /etc/systemd/system/
sudo cp /opt/paypos/deploy/backup/paypos-restore-drill.service /etc/systemd/system/
sudo cp /opt/paypos/deploy/backup/paypos-restore-drill.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now paypos-backup.timer paypos-restore-drill.timer
systemctl list-timers 'paypos-*'
```

Timer memakai zona `Asia/Jakarta` dan `Persistent=true`, jadi jadwal yang terlewat karena host mati akan dijalankan saat host hidup lagi.

## 5. Uji sekarang sebelum mengandalkan jadwal

```bash
# Backup dan salinan luar.
sudo systemctl start paypos-backup.service
sudo systemctl status paypos-backup.service
sudo journalctl -u paypos-backup.service -n 80 --no-pager

# Uji restore dari backup terbaru.
sudo systemctl start paypos-restore-drill.service
sudo systemctl status paypos-restore-drill.service
sudo journalctl -u paypos-restore-drill.service -n 80 --no-pager
```

Uji alarm dengan mengubah sementara `SUPABASE_DB_PASSWORD` ke nilai salah, lalu jalankan `paypos-backup.service` lagi. Pastikan Telegram atau webhook menerima alarm dan unit berstatus gagal. Kembalikan sandi setelah uji.

Manual tanpa systemd:

```bash
ENV_FILE=/etc/paypos/backup.env bash /opt/paypos/scripts/backup-job.sh
ENV_FILE=/etc/paypos/backup.env bash /opt/paypos/scripts/restore-drill-job.sh
```

Lihat juga bagian backup di [README utama](../../README.md).
