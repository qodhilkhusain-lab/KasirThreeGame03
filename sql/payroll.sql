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
alter table public.payroll_payouts add column if not exists entry_ids bigint[] not null default '{}';
with payout_windows as(
 select id,staff_id,entry_id_through,
  coalesce(lag(entry_id_through) over(partition by staff_id order by id),0) as previous_entry_id
 from public.payroll_payouts
)
update public.payroll_payouts p
set entry_ids=coalesce((
 select array_agg(e.id order by e.id)
 from public.payroll_daily_entries e
 where e.staff_id=w.staff_id and e.id>w.previous_entry_id and e.id<=w.entry_id_through
),'{}')
from payout_windows w
where p.id=w.id and coalesce(cardinality(p.entry_ids),0)=0;
alter table public.payroll_payouts add column if not exists paid_date date;
update public.payroll_payouts set paid_date=(paid_at at time zone 'Asia/Jakarta')::date where paid_date is null;
alter table public.payroll_payouts alter column paid_date set default current_date;
alter table public.payroll_payouts alter column paid_date set not null;

alter table public.expenses add column if not exists payroll_payout_id bigint references public.payroll_payouts(id) on delete cascade;
create unique index if not exists expenses_payroll_payout_unique on public.expenses(payroll_payout_id) where payroll_payout_id is not null;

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

insert into public.expenses(date,category,note,amount,created_by,payroll_payout_id)
select p.paid_date,'Gaji Karyawan',
 format('Karyawan: %s - Tanggal kerja: %s - Gaji: %s - Bonus: %s',s.name,
  (select string_agg(to_char(e.work_date,'DD/MM/YYYY'),', ' order by e.work_date) from public.payroll_daily_entries e where e.id=any(p.entry_ids)),
  p.salary_amount,p.bonus_amount),
 p.salary_amount+p.bonus_amount,p.paid_by,p.id
from public.payroll_payouts p
join public.payroll_staff s on s.id=p.staff_id
where not exists(select 1 from public.expenses e where e.payroll_payout_id=p.id);

alter table public.payroll_staff enable row level security;
alter table public.payroll_daily_entries enable row level security;
alter table public.payroll_payouts enable row level security;

drop policy if exists staff_shifts_read_owner on public.staff_shifts;
drop policy if exists payroll_staff_owner_all on public.payroll_staff;
create policy payroll_staff_owner_all on public.payroll_staff
 for all to authenticated using(public.is_owner()) with check(public.is_owner() and created_by=auth.uid());

drop policy if exists payroll_daily_entries_owner_all on public.payroll_daily_entries;
create policy payroll_daily_entries_owner_all on public.payroll_daily_entries
 for all to authenticated using(public.is_owner()) with check(public.is_owner() and created_by=auth.uid());

drop policy if exists payroll_payouts_owner_read on public.payroll_payouts;
create policy payroll_payouts_owner_read on public.payroll_payouts
 for select to authenticated using(public.is_owner());

drop policy if exists payroll_payouts_owner_insert on public.payroll_payouts;
create policy payroll_payouts_owner_insert on public.payroll_payouts
 for insert to authenticated with check(public.is_owner() and paid_by=auth.uid());

drop policy if exists payroll_payouts_owner_delete on public.payroll_payouts;
create policy payroll_payouts_owner_delete on public.payroll_payouts
 for delete to authenticated using(public.is_owner());

grant select, insert, update on public.payroll_staff, public.payroll_daily_entries to authenticated;
grant delete on public.payroll_daily_entries to authenticated;
grant select, insert, delete on public.payroll_payouts to authenticated;
grant usage, select on sequence public.payroll_staff_id_seq, public.payroll_daily_entries_id_seq, public.payroll_payouts_id_seq to authenticated;
