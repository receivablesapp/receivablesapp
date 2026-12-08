-- Record decision save execution times.
create table if not exists public.decision_save_metrics (
    id bigserial primary key,
    country text not null,
    invoice_number text not null,
    execution_time_ms numeric(12,3) not null,
    recorded_at timestamptz not null default clock_timestamp()
);

create index if not exists decision_save_metrics_recorded_at_idx
on public.decision_save_metrics (recorded_at desc);

grant select, insert
on public.decision_save_metrics to service_role;

grant usage, select
on sequence public.decision_save_metrics_id_seq to service_role;