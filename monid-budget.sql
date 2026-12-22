begin;
create schema if not exists omni_budget;
revoke all on schema omni_budget from public,anon,authenticated;
create table if not exists omni_budget.cap(
 singleton boolean primary key check(singleton),
 credential text not null,
 remaining integer not null default 1000000 check(remaining between 0 and 1000000)
);
create table if not exists omni_budget.calls(
 operation uuid primary key,
 quote integer not null check(quote between 1 and 20000),
 created_at timestamptz not null default now()
);
alter table omni_budget.calls enable row level security;
alter table omni_budget.cap enable row level security;
create or replace function public.reserve_omni_credit(credential_input text,operation_id uuid,quote_micros integer)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if quote_micros is null or quote_micros not between 1 and 20000 or operation_id is null then return false; end if;
 update omni_budget.cap set remaining=remaining-20000 where singleton and remaining>=20000 and credential=encode(sha256(convert_to(credential_input,'UTF8')),'hex');
 if not found then return false; end if;
 insert into omni_budget.calls(operation,quote) values(operation_id,quote_micros);
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.reserve_omni_credit(text,uuid,integer) from public,authenticated;
grant execute on function public.reserve_omni_credit(text,uuid,integer) to anon;
commit;
-- Only the initial installation returns the token. Never commit the result.
with seed as materialized (select gen_random_uuid()::text||gen_random_uuid()::text as token),
created as (insert into omni_budget.cap(singleton,credential) select true,encode(sha256(convert_to(token,'UTF8')),'hex') from seed on conflict do nothing returning singleton)
select seed.token as ledger_token from seed,created;