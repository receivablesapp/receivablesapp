-- Run during a controlled concurrent-save test in Supabase SQL Editor.
-- This is a live snapshot of sessions currently waiting on locks, not a historical report.
select
  pid,
  application_name,
  state,
  wait_event_type,
  wait_event,
  now() - query_start as query_age,
  left(query, 240) as query
from pg_stat_activity
where datname = current_database()
  and wait_event_type = 'Lock'
order by query_start;

-- Inspect decision table size and indexes used by the invoice key.
select
  pg_size_pretty(pg_total_relation_size('public.decisions')) as decisions_total_size,
  pg_size_pretty(pg_relation_size('public.decisions')) as decisions_table_size;

select indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'decisions'
order by indexname;

-- Identify sessions waiting for another transaction.
select
    blocked.pid as blocked_pid,
    blocked.application_name,
    blocked.wait_event_type,
    blocked.wait_event,
    blocker.pid as blocking_pid,
    now() - blocked.query_start as blocked_query_age,
    left(blocked.query, 200) as blocked_query,
    left(blocker.query, 200) as blocking_query
from pg_stat_activity blocked
join pg_stat_activity blocker
    on blocker.pid = any(pg_blocking_pids(blocked.pid))
where blocked.datname = current_database()
order by blocked.query_start;