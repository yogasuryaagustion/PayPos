-- Static QRIS payload (EMVCo text) used to build dynamic QRIS codes per order amount.
alter table public.store_settings
  add column if not exists qris_payload text;

alter table public.store_settings drop constraint if exists store_settings_qris_payload_check;
alter table public.store_settings
  add constraint store_settings_qris_payload_check
  check (
    qris_payload is null
    or (
      qris_payload like '000201%'
      and char_length(qris_payload) between 10 and 1500
    )
  );
