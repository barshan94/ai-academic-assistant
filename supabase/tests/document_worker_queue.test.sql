begin;

create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('13000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'worker-queue@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

insert into public.documents (id, owner_id, file_name, mime_type, file_size_bytes, status, created_at)
values
  ('23000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', 'exhausted-failed.pdf', 'application/pdf', 1024, 'failed', now() - interval '60 minutes'),
  ('23000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000001', 'retryable-failed.pdf', 'application/pdf', 1024, 'failed', now() - interval '50 minutes'),
  ('23000000-0000-4000-8000-000000000003', '13000000-0000-4000-8000-000000000001', 'queued.pdf', 'application/pdf', 1024, 'queued', now() - interval '40 minutes'),
  ('23000000-0000-4000-8000-000000000004', '13000000-0000-4000-8000-000000000001', 'stale-running.pdf', 'application/pdf', 1024, 'processing', now() - interval '30 minutes'),
  ('23000000-0000-4000-8000-000000000005', '13000000-0000-4000-8000-000000000001', 'fresh-running.pdf', 'application/pdf', 1024, 'processing', now() - interval '20 minutes');

-- More than one worker page of terminal failures must not hide new work.
insert into public.documents (id, owner_id, file_name, mime_type, file_size_bytes, status, created_at)
select
  ('23000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  '13000000-0000-4000-8000-000000000001',
  'exhausted-' || n || '.pdf',
  'application/pdf',
  1024,
  'failed',
  now() - interval '70 minutes' + n * interval '1 second'
from generate_series(10, 19) as n;

insert into public.processing_jobs (
  id, owner_id, document_id, stage, status, attempt_count, max_attempts,
  idempotency_key, started_at, created_at
)
values
  ('33000000-0000-4000-8000-000000000001', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001', 'ocr', 'failed', 3, 3, 'worker-queue-exhausted', null, now() - interval '60 minutes'),
  ('33000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000002', 'ocr', 'failed', 1, 3, 'worker-queue-retryable', null, now() - interval '50 minutes'),
  ('33000000-0000-4000-8000-000000000003', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000003', 'ocr', 'queued', 0, 3, 'worker-queue-queued', null, now() - interval '40 minutes'),
  ('33000000-0000-4000-8000-000000000004', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000004', 'ocr', 'running', 3, 3, 'worker-queue-stale-running', now() - interval '30 minutes', now() - interval '30 minutes'),
  ('33000000-0000-4000-8000-000000000005', '13000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000005', 'ocr', 'running', 1, 3, 'worker-queue-fresh-running', now() - interval '5 minutes', now() - interval '20 minutes');
insert into public.processing_jobs (
  id, owner_id, document_id, stage, status, attempt_count, max_attempts,
  idempotency_key, started_at, created_at
)
select
  ('33000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  '13000000-0000-4000-8000-000000000001',
  ('23000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'ocr',
  'failed',
  3,
  3,
  'worker-queue-exhausted-' || n,
  null,
  now() - interval '70 minutes' + n * interval '1 second'
from generate_series(10, 19) as n;

-- Older exhausted stale leases must not fill the bounded candidate window
-- ahead of queued/failed work that still has retry budget.
insert into public.documents (id, owner_id, file_name, mime_type, file_size_bytes, status, created_at)
select
  ('23000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  '13000000-0000-4000-8000-000000000001',
  'stale-backlog-' || n || '.pdf',
  'application/pdf',
  1024,
  'processing',
  now() - interval '80 minutes' + n * interval '1 second'
from generate_series(20, 29) as n;

-- A stale running job with retry budget must remain in the retryable priority tier.
insert into public.documents (id, owner_id, file_name, mime_type, file_size_bytes, status, created_at)
values (
  '23000000-0000-4000-8000-000000000030',
  '13000000-0000-4000-8000-000000000001',
  'stale-retryable.pdf',
  'application/pdf',
  1024,
  'processing',
  now() - interval '35 minutes'
);

insert into public.processing_jobs (
  id, owner_id, document_id, stage, status, attempt_count, max_attempts,
  idempotency_key, started_at, created_at
)
select
  ('33000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  '13000000-0000-4000-8000-000000000001',
  ('23000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'ocr',
  'running',
  3,
  3,
  'worker-queue-stale-backlog-' || n,
  now() - interval '30 minutes',
  now() - interval '80 minutes' + n * interval '1 second'
from generate_series(20, 29) as n;

insert into public.processing_jobs (
  id, owner_id, document_id, stage, status, attempt_count, max_attempts,
  idempotency_key, started_at, created_at
)
values (
  '33000000-0000-4000-8000-000000000030',
  '13000000-0000-4000-8000-000000000001',
  '23000000-0000-4000-8000-000000000030',
  'ocr',
  'running',
  1,
  3,
  'worker-queue-stale-retryable',
  now() - interval '30 minutes',
  now() - interval '35 minutes'
);

set local role service_role;

select is(
  (select count(*)::integer from public.list_claimable_document_jobs(now() - interval '15 minutes', 50)),
  14,
  'worker queue returns only retryable failed, queued and stale running jobs'
);

select ok(
  exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000002'),
  'retryable failed jobs remain eligible for retry'
);

select ok(
  exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000003'),
  'queued jobs remain eligible'
);

select ok(
  exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 50) where id = '33000000-0000-4000-8000-000000000004'),
  'stale running jobs remain eligible for terminalization or recovery'
);

select ok(
  exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000030'),
  'stale running jobs with retry budget remain in the retryable candidate tier'
);

select ok(
  not exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000004'),
  'exhausted stale jobs stay behind retryable jobs in the bounded candidate page'
);

select ok(
  not exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000001'),
  'exhausted failed jobs are excluded so they cannot starve the queue'
);

select ok(
  not exists(select 1 from public.list_claimable_document_jobs(now() - interval '15 minutes', 10) where id = '33000000-0000-4000-8000-000000000005'),
  'fresh running jobs are not claimed twice'
);

select is(
  (select array_agg(jobs.status order by jobs.ordinality)::text
   from public.list_claimable_document_jobs(now() - interval '15 minutes', 3) with ordinality as jobs),
  '{failed,queued,running}',
  'retryable jobs are returned before older exhausted stale leases'
);

select is(
  (select count(*)::integer from public.list_claimable_document_jobs(now() - interval '15 minutes', 1)),
  1,
  'worker candidate query respects its bounded result limit'
);

select throws_ok(
  $$select * from public.list_claimable_document_jobs(now(), 0)$$,
  'P0001',
  'Document worker candidate query parameters are invalid',
  'worker candidate query rejects an invalid lower result limit'
);

select throws_ok(
  $$select * from public.list_claimable_document_jobs(now(), 51)$$,
  'P0001',
  'Document worker candidate query parameters are invalid',
  'worker candidate query rejects a result limit above 50'
);

reset role;
select ok(
  not has_function_privilege('authenticated', 'public.list_claimable_document_jobs(timestamptz,integer)', 'EXECUTE'),
  'authenticated users cannot execute the worker candidate RPC'
);

select ok(
  not has_function_privilege('anon', 'public.list_claimable_document_jobs(timestamptz,integer)', 'EXECUTE'),
  'anonymous users cannot execute the worker candidate RPC'
);

select * from finish();
rollback;
