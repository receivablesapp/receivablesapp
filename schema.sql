-- ============================================================
-- Receivables Management: starting schema (FAULT INTACT)
-- Run this in the Supabase SQL editor before importing data.
--
-- This is the BEFORE state for the task. On purpose, the
-- decisions table has:
--   - no version column            -> nothing can detect a stale write
--   - no audit trail of changes    -> a silent revert leaves no trace
--   - updated_by free text         -> no reliable "who changed it"
-- You add the version column, the conditional update and the
-- audit trigger on camera as the fix.
-- ============================================================

-- Clean slate (safe to re-run)
drop table if exists decisions;
drop table if exists receivables;

-- ------------------------------------------------------------
-- 1. receivables: the invoice source the dashboard reads.
--    Import receivables.csv into this table after creating it.
--    Money is numeric (exact), doc_number is text, dates are date.
-- ------------------------------------------------------------
create table receivables (
  country                   text    not null,
  customer_name             text    not null,
  doc_number                text    not null,
  transaction_date          date,
  amount_line               numeric(18,2),
  balance                   numeric(18,2),
  local_currency            text,
  balance_local             numeric(20,2),
  detail_type               text,
  receivable_category       text,
  exclusion_list            text,
  currency                  text,
  exchange_rate             numeric(18,6),
  support_start_date        date,
  stage                     text,
  days_since_support_start  integer,
  due_date                  date,
  primary key (country, doc_number)
);

-- Helpful read indexes for the dashboard aggregates
create index receivables_category_idx on receivables (receivable_category);
create index receivables_country_idx  on receivables (country);

-- ------------------------------------------------------------
-- 2. decisions: the store being fixed. Starts EMPTY.
--    One row per invoice once an owner saves a comment or a
--    resolution. Key matches receivables (country, doc_number).
--
--    NOTE what is deliberately missing: no version, no
--    created_at/updated history table, no trigger. The save
--    path overwrites this row wholesale, which is the fault.
-- ------------------------------------------------------------
create table decisions (
  country            text  not null,
  invoice_number     text  not null,
  client_name        text,
  comment            text        default '',
  resolution         text        not null default 'Not Classified',
  original_category  text,
  moved_at           timestamptz,
  restored_at        timestamptz,
  last_updated       timestamptz default now(),
  updated_by         text        default 'unknown',
  primary key (country, invoice_number),
  constraint decisions_resolution_chk
    check (resolution in ('Not Classified', 'Churn', 'Write-off'))
);

-- Referential link so a decision always points at a real invoice
alter table decisions
  add constraint decisions_invoice_fk
  foreign key (country, invoice_number)
  references receivables (country, doc_number)
  on delete cascade;

-- ------------------------------------------------------------
-- Quick checks after you import receivables.csv
-- ------------------------------------------------------------
-- select count(*) from receivables;                 -- expect 340
-- select count(*) from decisions;                   -- expect 0
-- select receivable_category, count(*), sum(balance_local)
--   from receivables where balance_local > 0
--   group by receivable_category order by 1;
