-- =====================================================================
-- Tableros por persona dentro de un cliente.
--
-- Antes: cada persona veía TODOS los tableros activos de sus clientes.
-- Ahora: si a una persona se le marcan tableros de un cliente, de ese
-- cliente ve solo los marcados. Sin marcas, sigue viendo todos, como antes:
-- a nadie le cambia nada hasta que se le marque algo.
-- El equipo de Plurum (rol admin o analista) sigue viendo todo.
--
-- Se marcan en Administración > Usuarios ("Tableros que ve") o al invitar
-- (npm run invitar-usuarios -- ... --tablero vamos-ariba).
-- Correr UNA vez en Supabase > SQL Editor. Se puede volver a correr sin daño.
-- =====================================================================

-- 1. Las marcas.
create table if not exists public.usuario_tableros (
  user_id       uuid   not null references auth.users(id) on delete cascade,
  dashboard_id  bigint not null references public.dashboards(id) on delete cascade,
  creado_en     timestamptz not null default now(),
  primary key (user_id, dashboard_id)
);

create index if not exists usuario_tableros_dashboard_idx
  on public.usuario_tableros (dashboard_id);

-- Cada quien lee las suyas; el admin las maneja todas (como usuario_clientes).
alter table public.usuario_tableros enable row level security;

drop policy if exists usuario_tableros_lectura on public.usuario_tableros;
create policy usuario_tableros_lectura on public.usuario_tableros
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists usuario_tableros_admin on public.usuario_tableros;
create policy usuario_tableros_admin on public.usuario_tableros
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 2. ¿Puede la persona ver este tablero de este cliente? Sí, si no tiene
--    marcas en ese cliente o si este tablero está marcado. Es SECURITY
--    DEFINER, como is_admin() y puede_ver_todo(), para poder mirar los
--    tableros del cliente sin volver a pasar por la regla de dashboards.
create or replace function public.tablero_permitido(p_dashboard bigint, p_cliente bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
           select 1
             from usuario_tableros ut
             join dashboards d on d.id = ut.dashboard_id
            where ut.user_id = auth.uid()
              and d.cliente_id = p_cliente)
      or exists (
           select 1
             from usuario_tableros ut
            where ut.user_id = auth.uid()
              and ut.dashboard_id = p_dashboard);
$$;

revoke execute on function public.tablero_permitido(bigint, bigint) from public, anon;
grant  execute on function public.tablero_permitido(bigint, bigint) to authenticated;

-- 3. La regla con la que cada persona ve los tableros. Se cambia en un solo
--    paso (alter policy), sin quitarla en ningún momento.
alter policy "ver tableros por cliente" on public.dashboards
  using (
    is_active and (
      puede_ver_todo()
      or (
        cliente_id in (select uc.cliente_id from usuario_clientes uc where uc.user_id = auth.uid())
        and tablero_permitido(id, cliente_id)
      )
    )
  );

-- Para volver a la regla anterior, correr solo esto:
--
-- alter policy "ver tableros por cliente" on public.dashboards
--   using (
--     is_active and (
--       puede_ver_todo()
--       or cliente_id in (select usuario_clientes.cliente_id from usuario_clientes
--                          where usuario_clientes.user_id = auth.uid())
--     )
--   );
