begin;
do $$ begin
 if not exists(select from auth.users where id='00000000-0000-0000-0000-000000000000' and email_confirmed_at is not null) then raise exception 'Missing confirmed OmniCanvas owner'; end if;
end $$;
create table public.canvases(owner uuid primary key default auth.uid() references auth.users,revision bigint not null check(revision>0),workspace jsonb not null check(octet_length(workspace::text)<=4000000));
alter table public.canvases enable row level security;
revoke all on public.canvases from public,anon,authenticated;
grant select,insert,update on public.canvases to authenticated;
create policy canvas_owner on public.canvases for all to authenticated
using (owner=(select auth.uid()) and owner='00000000-0000-0000-0000-000000000000')
with check (owner=(select auth.uid()) and owner='00000000-0000-0000-0000-000000000000');
insert into storage.buckets(id,name,public,file_size_limit) values ('omni-private','omni-private',false,8388608);
create policy omni_files on storage.objects for all to authenticated
using(bucket_id='omni-private' and (select auth.uid())='00000000-0000-0000-0000-000000000000')
with check(bucket_id='omni-private' and (select auth.uid())='00000000-0000-0000-0000-000000000000');
commit;