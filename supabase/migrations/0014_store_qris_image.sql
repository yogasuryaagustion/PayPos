-- Store QRIS payment image (uploaded from Pengaturan, shown in POS and receipts).
alter table public.store_settings
  add column if not exists qris_image text;

alter table public.store_settings drop constraint if exists store_settings_qris_image_check;
alter table public.store_settings
  add constraint store_settings_qris_image_check
  check (
    qris_image is null
    or (
      qris_image like 'data:image/%'
      and char_length(qris_image) <= 1500000
    )
  );
