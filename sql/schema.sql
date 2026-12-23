create table profiles(id uuid primary key references auth.users on delete cascade, name text, role text not null default 'employee');
create table units(id bigint generated always as identity primary key, name text not null, type text not null, rate int not null, image_data text, active bool default true);
alter table public.units add column if not exists image_data text;
create table products(id bigint generated always as identity primary key, name text not null, category text not null, price int not null, stock int, active bool default true);
create table sessions(id bigint generated always as identity primary key, unit_id bigint references units, staff_id uuid default auth.uid(), staff_name text, shift_name text, started_at timestamptz default now(), ended_at timestamptz, planned_min int, planned_end_at timestamptz, rental_fee int default 0, rental_paid int not null default 0, menu_paid int not null default 0, items jsonb default '[]', paid int default 0, method text, status text default 'open');
create table if not exists public.staff_shifts(
 id bigint generated always as identity primary key,
 staff_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 guard_name text not null,
 shift_name text not null,
 started_at timestamptz not null default now(),
 ended_at timestamptz
);
create unique index if not exists one_open_shift_per_staff on public.staff_shifts(staff_id) where ended_at is null;
create table if not exists public.payroll_staff(
 id bigint generated always as identity primary key,
 name text not null,
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references auth.users(id)
);
create unique index if not exists payroll_staff_name_unique on public.payroll_staff(lower(name));
create table if not exists public.payroll_daily_entries(
 id bigint generated always as identity primary key,
 staff_id bigint not null references public.payroll_staff(id),
 work_date date not null,
 salary_amount int not null check(salary_amount>=0),
 bonus_amount int not null default 0 check(bonus_amount>=0),
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid() references auth.users(id),
 unique(staff_id,work_date),
 check(salary_amount+bonus_amount>0)
);
create table if not exists public.payroll_payouts(
 id bigint generated always as identity primary key,
 staff_id bigint not null references public.payroll_staff(id),
 salary_amount int not null check(salary_amount>=0),
 bonus_amount int not null check(bonus_amount>=0),
 entry_count int not null check(entry_count>0),
 entry_id_through bigint not null,
 entry_ids bigint[] not null default '{}',
 work_date_from date not null,
 work_date_to date not null,
 paid_date date not null default current_date,
 paid_at timestamptz not null default now(),
 paid_by uuid not null default auth.uid() references auth.users(id),
 check(work_date_from<=work_date_to),
 check(salary_amount+bonus_amount>0)
);
create table expenses(id bigint generated always as identity primary key, date date default current_date, category text, note text, amount int not null, created_by uuid references profiles(id) default auth.uid(), payroll_payout_id bigint references public.payroll_payouts(id) on delete cascade);
create unique index if not exists expenses_payroll_payout_unique on public.expenses(payroll_payout_id) where payroll_payout_id is not null;
alter table public.expenses add column if not exists created_by uuid references public.profiles(id) default auth.uid();
alter table public.expenses alter column created_by set default auth.uid();

create function is_owner() returns bool language sql security definer as $$ select exists(select 1 from profiles where id=auth.uid() and role='owner') $$;
create function new_user() returns trigger language plpgsql security definer as $$ begin insert into profiles(id,name) values(new.id, split_part(new.email,'@',1)); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();
create function take_stock(pid bigint, q int) returns void language sql security definer as $$ update products set stock=stock-q where id=pid and stock is not null $$;
create or replace function public.return_stock(pid bigint, q integer) returns void language sql security definer set search_path=public as $$ update public.products set stock=stock+q where id=pid and stock is not null and q>0 $$;
create or replace function public.add_payroll_payout_expense()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.expenses(date,category,note,amount,created_by,payroll_payout_id)
 select new.paid_date,'Gaji Karyawan',
  format('Karyawan: %s - Tanggal kerja: %s - Gaji: %s - Bonus: %s',s.name,
   (select string_agg(to_char(e.work_date,'DD/MM/YYYY'),', ' order by e.work_date) from public.payroll_daily_entries e where e.id=any(new.entry_ids)),
   new.salary_amount,new.bonus_amount),
  new.salary_amount+new.bonus_amount,new.paid_by,new.id
 from public.payroll_staff s where s.id=new.staff_id;
 if not found then raise exception 'Payroll staff % not found',new.staff_id; end if;
 return new;
end $$;
drop trigger if exists payroll_payout_create_expense on public.payroll_payouts;
create trigger payroll_payout_create_expense after insert on public.payroll_payouts
 for each row execute function public.add_payroll_payout_expense();

alter table public.sessions add column if not exists planned_end_at timestamptz;
alter table public.sessions add column if not exists rental_paid int not null default 0;
alter table public.sessions add column if not exists menu_paid int not null default 0;
alter table public.sessions add column if not exists shift_name text;

do $$ declare t text; begin
 foreach t in array array['profiles','units','products','sessions','staff_shifts','payroll_staff','payroll_daily_entries','payroll_payouts','expenses'] loop
  execute format('alter table %I enable row level security',t);
 end loop; end $$;

create policy r1 on profiles for select to authenticated using(true);
create policy r2 on units for select to authenticated using(true);
create policy r3 on products for select to authenticated using(true);
create policy r4 on sessions for select to authenticated using(true);
create policy w1 on units for all to authenticated using(is_owner()) with check(is_owner());
create policy w2 on products for all to authenticated using(is_owner()) with check(is_owner());
create policy w3 on expenses for all to authenticated using(is_owner()) with check(is_owner());
create policy expense_read_own on expenses for select to authenticated using(created_by=auth.uid());
create policy expense_insert_own on expenses for insert to authenticated with check(created_by=auth.uid() and exists(select 1 from profiles where id=auth.uid() and role='employee'));
create policy s1 on sessions for insert to authenticated with check(true);
create policy s2 on sessions for update to authenticated using(true);
create policy s3 on sessions for delete to authenticated using(is_owner());
create policy staff_shifts_read_own on public.staff_shifts for select to authenticated using(staff_id=auth.uid());
create policy staff_shifts_insert_own on public.staff_shifts for insert to authenticated with check(staff_id=auth.uid());
create policy staff_shifts_update_own on public.staff_shifts for update to authenticated using(staff_id=auth.uid()) with check(staff_id=auth.uid());
create policy payroll_staff_owner_all on public.payroll_staff for all to authenticated using(is_owner()) with check(is_owner() and created_by=auth.uid());
create policy payroll_daily_entries_owner_all on public.payroll_daily_entries for all to authenticated using(is_owner()) with check(is_owner() and created_by=auth.uid());
create policy payroll_payouts_owner_read on public.payroll_payouts for select to authenticated using(is_owner());
create policy payroll_payouts_owner_insert on public.payroll_payouts for insert to authenticated with check(is_owner() and paid_by=auth.uid());
create policy payroll_payouts_owner_delete on public.payroll_payouts for delete to authenticated using(is_owner());
alter publication supabase_realtime add table sessions;

grant usage on schema public to authenticated;
grant select on public.profiles, public.units, public.products, public.sessions, public.expenses to authenticated;
grant select, insert, update on public.staff_shifts to authenticated;
grant select, insert, update on public.payroll_staff, public.payroll_daily_entries to authenticated;
grant delete on public.payroll_daily_entries to authenticated;
grant select, insert, delete on public.payroll_payouts to authenticated;
grant insert, update on public.units, public.products, public.sessions to authenticated;
grant delete on public.sessions to authenticated;
grant insert on public.expenses to authenticated;
grant update, delete on public.expenses to authenticated;
grant usage, select on sequence public.units_id_seq, public.products_id_seq, public.sessions_id_seq, public.staff_shifts_id_seq, public.payroll_staff_id_seq, public.payroll_daily_entries_id_seq, public.payroll_payouts_id_seq, public.expenses_id_seq to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.take_stock(bigint, integer) to authenticated;
grant execute on function public.return_stock(bigint, integer) to authenticated;

-- Jadikan akunmu owner (ganti alamat email):
-- update public.profiles p set role='owner'
-- from auth.users u where p.id=u.id and lower(u.email)=lower('owner@threegame.com');
