-- =============================================================================
-- BBI COST STUDIO R&D - Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Separated Master Material Tables + Forward-Only Rate Snapshots + RBAC
-- =============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- 1. User Profiles & Roles
create table if not exists public.users_profile (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null,
  role text not null check (role in ('admin', 'rnd', 'costing', 'sales_guest')),
  created_at timestamptz not null default now()
);

-- Ensure columns exist if an older users_profile table already existed in Supabase
alter table public.users_profile add column if not exists email text;
alter table public.users_profile add column if not exists full_name text;
alter table public.users_profile add column if not exists role text not null default 'rnd';
alter table public.users_profile add column if not exists created_at timestamptz not null default now();

-- Helper function to read current user's role safely
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
as $$
  select role from public.users_profile where id = auth.uid();
$$;

-- 2. Master Settings (Tarif Standar & Tier Packing/Overhead)
create table if not exists public.master_settings (
  id text primary key default 'default',
  frame_full_weaving_price numeric(14,2) not null default 121000,
  frame_exposed_price numeric(14,2) not null default 141000,
  frame_labor_price numeric(14,2) not null default 30000,
  tyrus_price numeric(14,2) not null default 50000,
  coating_std_price numeric(14,2) not null default 15000,
  coating_wood_grain_price numeric(14,2) not null default 35000,
  packing_tiers_json jsonb not null default '[]'::jsonb,
  overhead_tiers_json jsonb not null default '[]'::jsonb,
  exchange_rate_usd numeric(14,2) not null default 16000,
  default_margin_pct numeric(6,2) not null default 30,
  default_fob_addon_usd numeric(14,2) not null default 12,
  updated_by uuid references public.users_profile(id),
  updated_at timestamptz not null default now()
);

-- 3. Separated Master Material Tables (Mirroring the 3 CSV files)
create table if not exists public.materials_accessories (
  id text primary key default gen_random_uuid()::text,
  code text unique not null,
  description text not null,
  unit text not null default 'Pcs',
  price_per_pcs numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.materials_pipes (
  id text primary key default gen_random_uuid()::text,
  metal_group text not null check (metal_group in ('Aluminium', 'Iron / SS')),
  section text not null,
  code text not null,
  description text not null,
  kg_per_batang numeric(10,4),
  unit text not null default 'Kg/Btg',
  updated_at timestamptz not null default now(),
  unique (code, description)
);

create table if not exists public.materials_weaving (
  id text primary key default gen_random_uuid()::text,
  category text not null check (category in ('SYNTHETIC RATTAN', 'ROPE', 'SHOCK')),
  name text unique not null,
  price_per_kg numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

-- 4. Projects (5-Stage R&D Workflow + Forward-Only Rate Snapshot)
create table if not exists public.projects (
  id text primary key default gen_random_uuid()::text,
  sku text unique not null,
  product_name text not null,
  category text not null check (category in ('Synthetic Rattan', 'Rope', 'Wooden')),
  dim_l numeric(10,2) not null default 0,
  dim_w numeric(10,2) not null default 0,
  dim_h numeric(10,2) not null default 0,
  rnd_stage smallint not null default 1 check (rnd_stage between 1 and 5),
  status text not null default 'pending' check (status in ('pending', 'waiting_owner_approval', 'approved')),
  frame_construction text not null default 'full_weave' check (frame_construction in ('full_weave', 'exposed')),
  tyrus_qty integer not null default 0,
  ref_image_url text,
  redesign_image_url text,
  notes text,
  rate_snapshot_json jsonb not null,
  bom_json jsonb not null default '{}'::jsonb,
  costing_json jsonb not null default '{}'::jsonb,
  created_by uuid references public.users_profile(id),
  created_by_name text,
  approved_by uuid references public.users_profile(id),
  approved_by_name text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Project BOM Items (7 Components)
create table if not exists public.project_bom_items (
  id text primary key default gen_random_uuid()::text,
  project_id text not null references public.projects(id) on delete cascade,
  component_type smallint not null check (component_type between 1 and 7),
  material_source text, -- 'accessories' | 'pipes' | 'weaving' | 'manual'
  material_id text,
  spec_detail jsonb not null default '{}'::jsonb,
  length_cm numeric(12,2) not null default 0,
  qty numeric(12,4) not null default 0,
  area_m2 numeric(12,4) not null default 0,
  layers integer not null default 1,
  waste_pct numeric(6,2) not null default 0,
  net_weight_kg numeric(12,4) not null default 0,
  gross_weight_kg numeric(12,4) not null default 0,
  unit_price_applied numeric(14,2) not null default 0,
  manual_cost_override numeric(14,2),
  subtotal_cost numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);

-- 6. Project Costing Summary
create table if not exists public.project_costing_summary (
  project_id text primary key references public.projects(id) on delete cascade,
  pure_hpp numeric(14,2) not null default 0,
  overhead_cost numeric(14,2) not null default 0,
  total_hpp numeric(14,2) not null default 0,
  target_margin_pct numeric(6,2) not null default 30,
  exwork_idr numeric(14,2) not null default 0,
  exwork_usd numeric(14,2) not null default 0,
  fob_addon_usd numeric(14,2) not null default 0,
  fob_usd numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);

-- 7. Tasks & Bug Reports
create table if not exists public.tasks (
  id text primary key default gen_random_uuid()::text,
  project_id text references public.projects(id) on delete set null,
  title text not null,
  description text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  deadline date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  request_image_url text,
  redesign_image_url text,
  assigned_to uuid references public.users_profile(id),
  created_by uuid references public.users_profile(id),
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.bug_reports (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  module text not null,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  description text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  reported_by uuid references public.users_profile(id),
  reported_by_name text,
  created_at timestamptz not null default now()
);

-- 8. Audit Logs
create table if not exists public.audit_logs (
  id text primary key default gen_random_uuid()::text,
  actor_id uuid references public.users_profile(id),
  actor_name text,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- Grants & Auto-Profile Trigger for Supabase Auth
-- STRICT SECURITY: Zero anon access to any table; public signup should be
-- disabled in Supabase Dashboard -> Authentication -> Providers -> Email.
-- =============================================================================
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

alter table public.master_settings add column if not exists frame_full_weaving_labor_price numeric(14,2) not null default 25000;
alter table public.master_settings add column if not exists show_selling_price_to_sales boolean not null default false;
-- Drop deprecated plaintext admin_pin column if it was added previously
alter table public.master_settings drop column if exists admin_pin;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
begin
  -- Least privilege: new accounts default to sales_guest until Admin assigns a role.
  -- Only the designated Owner email is bootstrapped as admin.
  if lower(new.email) = 'wahyudidubali@gmail.com' then
    assigned_role := 'admin';
  else
    assigned_role := 'sales_guest';
  end if;

  insert into public.users_profile (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    assigned_role
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case when lower(excluded.email) = 'wahyudidubali@gmail.com' then 'admin' else public.users_profile.role end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Backfill existing auth.users into users_profile if any already exist
insert into public.users_profile (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1)),
  'admin'
from auth.users u
where u.email is not null
  and not exists (
    select 1 from public.users_profile up
    where lower(up.email) = lower(u.email) and up.id <> u.id
  )
on conflict (id) do update
  set email = excluded.email,
      role = case when lower(excluded.email) = 'wahyudidubali@gmail.com' then 'admin' else public.users_profile.role end;

-- Ensure new columns exist if tables were created by an earlier schema version
alter table public.projects add column if not exists frame_construction text not null default 'full_weave';
alter table public.projects add column if not exists tyrus_qty integer not null default 0;
alter table public.projects add column if not exists bom_json jsonb not null default '{}'::jsonb;
alter table public.projects add column if not exists costing_json jsonb not null default '{}'::jsonb;
alter table public.projects add column if not exists created_by_name text;
alter table public.projects add column if not exists approved_by_name text;
alter table public.tasks add column if not exists created_by_name text;
alter table public.bug_reports add column if not exists reported_by_name text;

-- Migrate uuid PK/FK columns to text if tables were created by v1 schema
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'master_settings' and column_name = 'id' and data_type = 'uuid'
  ) then
    alter table public.project_bom_items drop constraint if exists project_bom_items_project_id_fkey;
    alter table public.project_costing_summary drop constraint if exists project_costing_summary_project_id_fkey;
    alter table public.tasks drop constraint if exists tasks_project_id_fkey;
    drop view if exists public.v_materials_accessories_rnd;
    drop view if exists public.v_materials_weaving_rnd;

    alter table public.master_settings alter column id type text using id::text;
    alter table public.master_settings alter column id set default 'default';
    alter table public.materials_accessories alter column id type text using id::text;
    alter table public.materials_pipes alter column id type text using id::text;
    alter table public.materials_weaving alter column id type text using id::text;
    alter table public.projects alter column id type text using id::text;
    alter table public.project_bom_items alter column id type text using id::text;
    alter table public.project_bom_items alter column project_id type text using project_id::text;
    alter table public.project_costing_summary alter column project_id type text using project_id::text;
    alter table public.tasks alter column id type text using id::text;
    alter table public.tasks alter column project_id type text using project_id::text;
    alter table public.bug_reports alter column id type text using id::text;
    alter table public.audit_logs alter column id type text using id::text;

    alter table public.project_bom_items
      add constraint project_bom_items_project_id_fkey foreign key (project_id) references public.projects(id) on delete cascade;
    alter table public.project_costing_summary
      add constraint project_costing_summary_project_id_fkey foreign key (project_id) references public.projects(id) on delete cascade;
    alter table public.tasks
      add constraint tasks_project_id_fkey foreign key (project_id) references public.projects(id) on delete set null;
  end if;
end $$;

-- =============================================================================
-- Row-Level Security (RLS) Policies — STRICT RBAC (Zero Anon Access)
-- =============================================================================
alter table public.users_profile enable row level security;
alter table public.master_settings enable row level security;
alter table public.materials_accessories enable row level security;
alter table public.materials_pipes enable row level security;
alter table public.materials_weaving enable row level security;
alter table public.projects enable row level security;
alter table public.project_bom_items enable row level security;
alter table public.project_costing_summary enable row level security;
alter table public.tasks enable row level security;
alter table public.bug_reports enable row level security;
alter table public.audit_logs enable row level security;

-- Drop any old open/anon policies
drop policy if exists "App sync full access users_profile" on public.users_profile;
drop policy if exists "App sync full access master_settings" on public.master_settings;
drop policy if exists "App sync full access materials_accessories" on public.materials_accessories;
drop policy if exists "App sync full access materials_pipes" on public.materials_pipes;
drop policy if exists "App sync full access materials_weaving" on public.materials_weaving;
drop policy if exists "App sync full access projects" on public.projects;
drop policy if exists "App sync full access project_bom_items" on public.project_bom_items;
drop policy if exists "App sync full access project_costing_summary" on public.project_costing_summary;
drop policy if exists "App sync full access tasks" on public.tasks;
drop policy if exists "App sync full access bug_reports" on public.bug_reports;
drop policy if exists "App sync full access audit_logs" on public.audit_logs;

-- Users Profile (Own profile read, Admin manage all)
drop policy if exists "Users can view own profile or admin views all" on public.users_profile;
create policy "Users can view own profile or admin views all"
  on public.users_profile for select to authenticated
  using (auth.uid() = id or public.current_user_role() = 'admin');

drop policy if exists "Admin manage users_profile" on public.users_profile;
create policy "Admin manage users_profile"
  on public.users_profile for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Master Settings (Hidden from R&D and Sales!)
drop policy if exists "Admin & Costing read master_settings" on public.master_settings;
create policy "Admin & Costing read master_settings"
  on public.master_settings for select to authenticated
  using (public.current_user_role() in ('admin', 'costing'));

drop policy if exists "Admin manage master_settings" on public.master_settings;
create policy "Admin manage master_settings"
  on public.master_settings for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Materials: Pipes (No price column — all authenticated roles may read specs)
drop policy if exists "Authenticated read materials_pipes" on public.materials_pipes;
create policy "Authenticated read materials_pipes"
  on public.materials_pipes for select to authenticated
  using (auth.role() = 'authenticated');

drop policy if exists "Admin manage materials_pipes" on public.materials_pipes;
create policy "Admin manage materials_pipes"
  on public.materials_pipes for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Materials: Accessories & Weaving (Prices hidden from R&D AND Sales!)
drop policy if exists "Admin/Costing/Sales read materials_accessories" on public.materials_accessories;
drop policy if exists "Admin/Costing read materials_accessories" on public.materials_accessories;
create policy "Admin/Costing read materials_accessories"
  on public.materials_accessories for select to authenticated
  using (public.current_user_role() in ('admin', 'costing'));

drop policy if exists "Admin manage materials_accessories" on public.materials_accessories;
create policy "Admin manage materials_accessories"
  on public.materials_accessories for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "Admin/Costing/Sales read materials_weaving" on public.materials_weaving;
drop policy if exists "Admin/Costing read materials_weaving" on public.materials_weaving;
create policy "Admin/Costing read materials_weaving"
  on public.materials_weaving for select to authenticated
  using (public.current_user_role() in ('admin', 'costing'));

drop policy if exists "Admin manage materials_weaving" on public.materials_weaving;
create policy "Admin manage materials_weaving"
  on public.materials_weaving for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Safe Zero-Price Views for R&D and Sales
create or replace view public.v_materials_accessories_rnd as
  select id, code, description, unit from public.materials_accessories;

create or replace view public.v_materials_weaving_rnd as
  select id, category, name from public.materials_weaving;

grant select on public.v_materials_accessories_rnd to authenticated;
grant select on public.v_materials_weaving_rnd to authenticated;

-- Projects
drop policy if exists "Projects read by role" on public.projects;
create policy "Projects read by role"
  on public.projects for select to authenticated
  using (
    public.current_user_role() in ('admin', 'rnd', 'costing')
    or (public.current_user_role() = 'sales_guest' and status = 'approved')
  );

drop policy if exists "R&D, Costing, Admin insert projects" on public.projects;
create policy "R&D, Costing, Admin insert projects"
  on public.projects for insert to authenticated
  with check (public.current_user_role() in ('admin', 'rnd', 'costing'));

drop policy if exists "Update non-approved projects or Admin approve" on public.projects;
create policy "Update non-approved projects or Admin approve"
  on public.projects for update to authenticated
  using (
    public.current_user_role() = 'admin'
    or (public.current_user_role() in ('rnd', 'costing') and status <> 'approved')
  )
  with check (
    public.current_user_role() = 'admin'
    or (public.current_user_role() in ('rnd', 'costing') and status <> 'approved')
  );

drop policy if exists "Admin delete projects" on public.projects;
create policy "Admin delete projects"
  on public.projects for delete to authenticated
  using (public.current_user_role() = 'admin');

-- Costing Summary (STRICT: Hidden from R&D AND Sales!)
drop policy if exists "Admin, Costing, Sales (approved) read costing summary" on public.project_costing_summary;
drop policy if exists "Admin & Costing read costing summary" on public.project_costing_summary;
create policy "Admin & Costing read costing summary"
  on public.project_costing_summary for select to authenticated
  using (public.current_user_role() in ('admin', 'costing'));

drop policy if exists "Admin & Costing manage costing summary" on public.project_costing_summary;
create policy "Admin & Costing manage costing summary"
  on public.project_costing_summary for all to authenticated
  using (public.current_user_role() in ('admin', 'costing'))
  with check (public.current_user_role() in ('admin', 'costing'));

-- BOM Items
drop policy if exists "BOM items read by role" on public.project_bom_items;
create policy "BOM items read by role"
  on public.project_bom_items for select to authenticated
  using (
    public.current_user_role() in ('admin', 'rnd', 'costing')
    or (
      public.current_user_role() = 'sales_guest'
      and exists (select 1 from public.projects p where p.id = project_id and p.status = 'approved')
    )
  );

drop policy if exists "R&D, Costing, Admin modify unlocked BOM" on public.project_bom_items;
create policy "R&D, Costing, Admin modify unlocked BOM"
  on public.project_bom_items for all to authenticated
  using (
    public.current_user_role() = 'admin'
    or (
      public.current_user_role() in ('rnd', 'costing')
      and exists (select 1 from public.projects p where p.id = project_id and p.status <> 'approved')
    )
  );

-- Tasks
drop policy if exists "Authenticated read tasks" on public.tasks;
create policy "Authenticated read tasks"
  on public.tasks for select to authenticated
  using (auth.role() = 'authenticated');

drop policy if exists "Authenticated insert tasks" on public.tasks;
create policy "Authenticated insert tasks"
  on public.tasks for insert to authenticated
  with check (auth.role() = 'authenticated');

drop policy if exists "Authenticated manage tasks and bugs" on public.tasks;
create policy "Authenticated manage tasks and bugs"
  on public.tasks for all to authenticated
  using (public.current_user_role() in ('admin', 'rnd', 'costing'))
  with check (public.current_user_role() in ('admin', 'rnd', 'costing'));

-- Bug Reports
drop policy if exists "Authenticated report bugs" on public.bug_reports;
drop policy if exists "Authenticated read bug_reports" on public.bug_reports;
drop policy if exists "Authenticated insert bug_reports" on public.bug_reports;
drop policy if exists "Admin manage bug_reports" on public.bug_reports;
create policy "Authenticated read bug_reports"
  on public.bug_reports for select to authenticated
  using (auth.role() = 'authenticated');
create policy "Authenticated insert bug_reports"
  on public.bug_reports for insert to authenticated
  with check (auth.role() = 'authenticated');
create policy "Admin manage bug_reports"
  on public.bug_reports for update to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Audit Logs (APPEND-ONLY: Admin read, Authenticated insert, NO update/delete!)
drop policy if exists "Admin read audit_logs; all insert" on public.audit_logs;
drop policy if exists "Admin read audit_logs" on public.audit_logs;
create policy "Admin read audit_logs"
  on public.audit_logs for select to authenticated
  using (public.current_user_role() = 'admin');

drop policy if exists "Authenticated insert audit_logs" on public.audit_logs;
create policy "Authenticated insert audit_logs"
  on public.audit_logs for insert to authenticated
  with check (auth.role() = 'authenticated');

drop policy if exists "Admin update audit_logs" on public.audit_logs;

-- =============================================================================
-- Enable Supabase Realtime Replication (postgres_changes)
-- =============================================================================
do $$
declare
  tbl text;
  tables text[] := array[
    'master_settings',
    'materials_accessories',
    'materials_pipes',
    'materials_weaving',
    'projects',
    'project_bom_items',
    'project_costing_summary',
    'tasks',
    'bug_reports',
    'audit_logs'
  ];
begin
  foreach tbl in array tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;
