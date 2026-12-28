-- ============================================================================
-- RATÃO DO CORTE - SCHEMA DO BANCO DE DADOS (SUPABASE / POSTGRESQL)
-- ============================================================================
-- Como usar:
-- 1. Crie um projeto gratuito em https://supabase.com
-- 2. Vá em "SQL Editor" -> "New query"
-- 3. Cole todo este conteúdo e clique em "Run"
-- ============================================================================

-- Extensão para geração de UUID (geralmente já habilitada no Supabase)
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABELA DE SERVIÇOS
-- ----------------------------------------------------------------------------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 240),
  price numeric(10, 2) not null check (price >= 0),
  active boolean not null default true
);

-- ----------------------------------------------------------------------------
-- 2. TABELA DE AGENDAMENTOS
-- ----------------------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id) on delete restrict,
  customer_name text not null check (char_length(trim(customer_name)) >= 2),
  customer_phone text not null check (char_length(regexp_replace(customer_phone, '\D', '', 'g')) >= 10),
  date text not null check (date ~ '^\d{4}-\d{2}-\d{2}$'),
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

-- Índice UNIQUE parcial para impedir agendamento duplicado (double booking)
-- quando o horário não estiver cancelado.
create unique index if not exists idx_appointments_unique_active_slot
  on public.appointments (date, time)
  where status <> 'cancelled';

create index if not exists idx_appointments_date
  on public.appointments (date);

-- ----------------------------------------------------------------------------
-- 3. TABELA DE HORÁRIOS BLOQUEADOS PELO BARBEIRO
-- ----------------------------------------------------------------------------
create table if not exists public.blocked_slots (
  id uuid primary key default gen_random_uuid(),
  date text not null check (date ~ '^\d{4}-\d{2}-\d{2}$'),
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  reason text default ''
);

create unique index if not exists idx_blocked_slots_unique_datetime
  on public.blocked_slots (date, time);

create index if not exists idx_blocked_slots_date
  on public.blocked_slots (date);

-- ----------------------------------------------------------------------------
-- 4. FUNÇÃO PÚBLICA SEGURA PARA CONSULTAR HORÁRIOS OCUPADOS (SEM DADOS PESSOAIS)
-- ----------------------------------------------------------------------------
-- Retorna apenas o horário e a duração dos agendamentos ativos daquela data.
-- Nome e telefone dos outros clientes NUNCA são expostos ao público.
create or replace function public.get_booked_slots(p_date text)
returns table (
  slot_time text,
  duration_minutes integer
)
language sql
security definer
set search_path = public
stable
as $$
  select
    a.time as slot_time,
    s.duration_minutes
  from public.appointments a
  inner join public.services s on s.id = a.service_id
  where a.date = p_date
    and a.status <> 'cancelled'
  order by a.time asc;
$$;

revoke all on function public.get_booked_slots(text) from public;
grant execute on function public.get_booked_slots(text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. TRIGGER DE VALIDAÇÃO DE SOBREPOSIÇÃO E BLOQUEIOS (ANTI-CONFLITO REAL)
-- ----------------------------------------------------------------------------
-- Além do índice UNIQUE em (date, time), garante que um serviço de 60 min não
-- sobreponha outro agendamento ou horário bloqueado (e vice-versa).
create or replace function public.check_appointment_availability()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_start integer;
  v_new_end integer;
  v_new_duration integer;
  v_conflict_exists boolean;
  v_blocked_exists boolean;
begin
  -- Se o agendamento está sendo cancelado, não precisa validar conflito
  if new.status = 'cancelled' then
    return new;
  end if;

  -- Calcula início e fim em minutos
  v_new_start := split_part(new.time, ':', 1)::integer * 60 + split_part(new.time, ':', 2)::integer;

  select duration_minutes into v_new_duration
  from public.services
  where id = new.service_id and active = true;

  if v_new_duration is null then
    raise exception 'Serviço inválido ou inativo.' using errcode = '22023';
  end if;

  v_new_end := v_new_start + v_new_duration;

  -- Verifica se há sobreposição com horários bloqueados (cada bloqueio = janela de 30 min)
  select exists (
    select 1
    from public.blocked_slots b
    where b.date = new.date
      and (split_part(b.time, ':', 1)::integer * 60 + split_part(b.time, ':', 2)::integer) < v_new_end
      and (split_part(b.time, ':', 1)::integer * 60 + split_part(b.time, ':', 2)::integer + 30) > v_new_start
  ) into v_blocked_exists;

  if v_blocked_exists then
    raise exception 'Este horário está bloqueado pelo barbeiro.' using errcode = '23505';
  end if;

  -- Verifica se há sobreposição com outro agendamento ativo
  select exists (
    select 1
    from public.appointments a
    inner join public.services s on s.id = a.service_id
    where a.date = new.date
      and a.status <> 'cancelled'
      and a.id is distinct from new.id
      and v_new_start < (split_part(a.time, ':', 1)::integer * 60 + split_part(a.time, ':', 2)::integer + s.duration_minutes)
      and v_new_end > (split_part(a.time, ':', 1)::integer * 60 + split_part(a.time, ':', 2)::integer)
  ) into v_conflict_exists;

  if v_conflict_exists then
    raise exception 'Este horário já está reservado.' using errcode = '23505';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_check_appointment_availability on public.appointments;
create trigger trg_check_appointment_availability
  before insert or update on public.appointments
  for each row
  execute function public.check_appointment_availability();

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) E PERMISSÕES
-- ----------------------------------------------------------------------------
alter table public.services enable row level security;
alter table public.appointments enable row level security;
alter table public.blocked_slots enable row level security;

-- Limpa políticas antigas caso execute o script novamente
drop policy if exists "Public read active services" on public.services;
drop policy if exists "Authenticated full access services" on public.services;
drop policy if exists "Public insert appointments" on public.appointments;
drop policy if exists "Authenticated full access appointments" on public.appointments;
drop policy if exists "Public read blocked slots" on public.blocked_slots;
drop policy if exists "Authenticated full access blocked slots" on public.blocked_slots;

-- Permissões de tabela/coluna (camada extra de privacidade)
grant usage on schema public to anon, authenticated;

revoke all on public.services from anon;
grant select on public.services to anon;
grant all on public.services to authenticated;

revoke all on public.appointments from anon;
grant insert (service_id, customer_name, customer_phone, date, time, status) on public.appointments to anon;
grant all on public.appointments to authenticated;

revoke all on public.blocked_slots from anon;
-- Público lê APENAS date e time (o campo 'reason' fica privado para o barbeiro)
grant select (date, time) on public.blocked_slots to anon;
grant all on public.blocked_slots to authenticated;

-- Políticas: SERVICES
create policy "Public read active services"
  on public.services
  for select
  to anon
  using (active = true);

create policy "Authenticated full access services"
  on public.services
  for all
  to authenticated
  using (true)
  with check (true);

-- Políticas: APPOINTMENTS
create policy "Public insert appointments"
  on public.appointments
  for insert
  to anon
  with check (
    status = 'scheduled'
    and char_length(trim(customer_name)) >= 2
    and char_length(regexp_replace(customer_phone, '\D', '', 'g')) >= 10
    and exists (
      select 1 from public.services s
      where s.id = service_id and s.active = true
    )
  );

create policy "Authenticated full access appointments"
  on public.appointments
  for all
  to authenticated
  using (true)
  with check (true);

-- Políticas: BLOCKED_SLOTS
create policy "Public read blocked slots"
  on public.blocked_slots
  for select
  to anon
  using (true);

create policy "Authenticated full access blocked slots"
  on public.blocked_slots
  for all
  to authenticated
  using (true)
  with check (true);

-- ----------------------------------------------------------------------------
-- 7. DADOS INICIAIS (SERVIÇOS REAIS - RATÃO DO CORTE)
-- ----------------------------------------------------------------------------
-- Evita duplicar caso o script seja executado mais de uma vez
insert into public.services (name, duration_minutes, price, active)
select v.name, v.duration_minutes, v.price, v.active
from (
  values
    ('Corte', 30, 25.00, true),
    ('Barba', 20, 20.00, true),
    ('Corte + Sobrancelha + Bigode', 40, 30.00, true),
    ('Corte + Barba', 60, 40.00, true),
    ('Pigmentação Simples', 30, 30.00, true),
    ('Pigmentação Completa', 50, 60.00, true),
    ('Relaxamento Simples', 20, 30.00, true),
    ('Relaxamento Completo', 50, 60.00, true),
    ('Luzes Simples', 120, 40.00, true),
    ('Luzes Completa', 180, 70.00, true),
    ('Nevou Simples', 120, 60.00, true),
    ('Nevou Completo', 180, 90.00, true),
    ('Plano Mensal', 40, 95.00, true)
) as v(name, duration_minutes, price, active)
where not exists (
  select 1 from public.services s where s.name = v.name
);
