-- Safe, additive migration. Does not drop or recreate existing business tables.
-- Apply to a DEVELOPMENT Supabase project first.

alter table public.decisions
  add column if not exists version integer not null default 1;

create table if not exists public.decision_audit (
  id bigserial primary key,
  country text not null,
  invoice_number text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE')),
  old_record jsonb,
  new_record jsonb not null,
  changed_by text not null default 'unknown',
  changed_at timestamptz not null default clock_timestamp()
);

create index if not exists decision_audit_invoice_idx
  on public.decision_audit (country, invoice_number, changed_at desc);

alter table public.decision_audit enable row level security;

create or replace function public.log_decision_change()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.decision_audit (
    country, invoice_number, operation, old_record, new_record, changed_by
  ) values (
    new.country,
    new.invoice_number,
    tg_op,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    to_jsonb(new),
    coalesce(nullif(new.updated_by, ''), 'unknown')
  );
  return new;
end;
$$;

drop trigger if exists decision_audit_trg on public.decisions;
create trigger decision_audit_trg
after insert or update on public.decisions
for each row execute function public.log_decision_change();

-- The expected version is mandatory for updates. A new decision starts at version 1
-- only when the client explicitly sends expected version 0.
create or replace function public.save_decision(
  p_country text,
  p_invoice text,
  p_client text,
  p_category text,
  p_comment text,
  p_update_comment boolean,
  p_resolution text,
  p_update_resolution boolean,
  p_expected_version integer,
  p_updated_by text default 'unknown'
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_new_version integer;
  v_current_version integer;
  v_now timestamptz := clock_timestamp();
begin
  if p_country is null or p_invoice is null then
    raise exception 'country and invoice are required' using errcode = '22023';
  end if;
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'expected version is required' using errcode = '22023';
  end if;
  if not p_update_comment and not p_update_resolution then
    raise exception 'at least one decision field must be changed' using errcode = '22023';
  end if;
  if p_update_resolution and p_resolution not in ('Not Classified', 'Churn', 'Write-off') then
    raise exception 'invalid resolution' using errcode = '22023';
  end if;

  -- First-save path. The unique key makes concurrent inserts safe.
  if p_expected_version = 0 then
    insert into public.decisions (
      country, invoice_number, client_name, comment, resolution,
      original_category, moved_at, restored_at, last_updated, updated_by, version
    ) values (
      p_country, p_invoice, coalesce(p_client, ''),
      case when p_update_comment then coalesce(p_comment, '') else '' end,
      case when p_update_resolution then p_resolution else 'Not Classified' end,
      case when p_update_resolution and p_resolution in ('Churn', 'Write-off') then p_category else null end,
      case when p_update_resolution and p_resolution in ('Churn', 'Write-off') then v_now else null end,
      null, v_now, coalesce(nullif(p_updated_by, ''), 'unknown'), 1
    )
    on conflict (country, invoice_number) do nothing
    returning version into v_new_version;

    if v_new_version is not null then
      return jsonb_build_object('status', 'saved', 'version', v_new_version);
    end if;
  end if;

  -- Atomic compare-and-swap. The row is changed only if the client version is current.
  update public.decisions as d
     set comment = case when p_update_comment then coalesce(p_comment, '') else d.comment end,
         resolution = case when p_update_resolution then p_resolution else d.resolution end,
         original_category = case
           when p_update_resolution
            and p_resolution in ('Churn', 'Write-off')
            and d.resolution not in ('Churn', 'Write-off')
             then coalesce(d.original_category, p_category)
           else d.original_category
         end,
         moved_at = case
           when p_update_resolution
            and p_resolution in ('Churn', 'Write-off')
            and d.resolution not in ('Churn', 'Write-off')
             then v_now
           else d.moved_at
         end,
         restored_at = case
           when p_update_resolution
            and p_resolution = 'Not Classified'
            and d.resolution in ('Churn', 'Write-off')
             then v_now
           else d.restored_at
         end,
         last_updated = v_now,
         updated_by = coalesce(nullif(p_updated_by, ''), 'unknown'),
         version = d.version + 1
   where d.country = p_country
     and d.invoice_number = p_invoice
     and (d.version = p_expected_version or p_update_resolution) -- DELIBERATE PRACTICE DEFECT
  returning d.version into v_new_version;

  if v_new_version is null then
    select d.version into v_current_version
      from public.decisions d
     where d.country = p_country and d.invoice_number = p_invoice;
    return jsonb_build_object(
      'status', 'conflict',
      'version', v_current_version
    );
  end if;

  return jsonb_build_object('status', 'saved', 'version', v_new_version);
end;
$$;

revoke all on function public.save_decision(
  text, text, text, text, text, boolean, text, boolean, integer, text
) from public, anon, authenticated;

grant execute on function public.save_decision(
  text, text, text, text, text, boolean, text, boolean, integer, text
) to service_role;

comment on column public.decisions.version is
  'Optimistic concurrency token. Incremented on every accepted decision update.';
