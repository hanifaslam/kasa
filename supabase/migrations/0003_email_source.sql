-- Migration 0003: Allow 'EMAIL' as a transaction source (Gmail/Bank notification auto-entry)
alter table public.transactions
  drop constraint if exists transactions_source_check;

alter table public.transactions
  add constraint transactions_source_check
  check (source in ('APP', 'TELEGRAM', 'OCR', 'EMAIL'));
