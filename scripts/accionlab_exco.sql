-- =====================================================================
-- AcciónLab EXCO (Banconal, diciembre de 2026): sala digital de los laboratorios
-- Mismo esquema de la sala Efecto Quantum (GEB): los celulares escriben en una tabla
-- con la llave publicable (solo insertar) y leen el estado de su sala con una función;
-- el tablero del facilitador (Datta /d/accionlab-exco) lee todo y habilita las
-- secciones por medio de /api/accionlab, con la sesión del equipo de Plurum.
-- Correr UNA vez en Supabase > SQL Editor. Se puede volver a correr sin perder datos.
-- =====================================================================

-- 1. Control de cada sala (un laboratorio = una sala, identificada por un token que va en el QR)
create table if not exists public.accionlab_control (
  sala        text primary key,
  lab         text not null,
  nombre      text not null,
  actual      text not null default 'espera',
  sombras     smallint[],                      -- si el facilitador fija las 3 sombras (p. ej. por empate)
  actualizado timestamptz not null default now()
);
alter table public.accionlab_control enable row level security;

drop policy if exists accionlab_control_leer on public.accionlab_control;
create policy accionlab_control_leer on public.accionlab_control
  for select to authenticated using (public.es_admin() or public.es_equipo());
drop policy if exists accionlab_control_cambiar on public.accionlab_control;
create policy accionlab_control_cambiar on public.accionlab_control
  for update to authenticated using (public.es_admin() or public.es_equipo())
  with check (public.es_admin() or public.es_equipo());

insert into public.accionlab_control (sala, lab, nombre) values
  ('qq5cxie7', 'L01', 'Mercadeo de Producto'),
  ('g3x64b6i', 'L02', 'Análisis de Préstamos Personales y Tarjetas de Crédito + Agropecuaria, Producción y Desarrollo'),
  ('y12v4pbo', 'L03', 'Gestión de Órdenes Judiciales'),
  ('izzpyjbe', 'L04', 'Seguridad Tecnológica'),
  ('yfx1ari7', 'L05', 'Liquidación de Préstamos'),
  ('17alfvhi', 'L06', 'Operaciones de Tarjetas, Emisión y Adquirencia'),
  ('xn51rwt3', 'L07', 'Soporte de Pagos y Administración de Operaciones'),
  ('5umq64ro', 'L08', 'Análisis de Mercados Financieros'),
  ('rtsq2j1s', 'L09', 'Mantenimiento'),
  ('lb84oweh', 'L10', 'Prevención y Control'),
  ('8e48kq46', 'L11', 'Otras áreas de Gobernanza y Gestión de TI'),
  ('tirlgom6', 'L12', 'Revisión de Cartera'),
  ('p9zgt6tk', 'L13', 'Recuperación de Créditos Corporativos'),
  ('ylsm882l', 'L14', 'Banca Agropecuaria Occidental'),
  ('qgpb1wge', 'L15', 'Gobierno y Calidad de Datos'),
  ('ca7tg5xv', 'L16', 'Otras áreas de Procesos y Mejora Continua'),
  ('5ezl0b4i', 'L17', 'Otras áreas de Innovación'),
  ('9ot690g5', 'L18', 'Productos Financieros Internos')
on conflict (sala) do update set lab = excluded.lab, nombre = excluded.nombre;

-- 2. Respuestas (una fila por envío; se toma la última de cada persona)
create table if not exists public.accionlab_respuestas (
  id        bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  sala      text not null references public.accionlab_control(sala),
  pid       text not null,
  tipo      text not null,
  grupo     smallint,
  nombre    text,
  datos     jsonb not null default '{}'::jsonb
);
create index if not exists accionlab_respuestas_sala on public.accionlab_respuestas (sala, tipo, creado_en);
alter table public.accionlab_respuestas enable row level security;

-- la sala existe y no está cerrada (se usa en la política de inserción)
create or replace function public.accionlab_sala_abierta(p_sala text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from accionlab_control where sala = p_sala and actual <> 'cerrada');
$$;
grant execute on function public.accionlab_sala_abierta(text) to anon, authenticated;

drop policy if exists accionlab_respuestas_insertar on public.accionlab_respuestas;
create policy accionlab_respuestas_insertar on public.accionlab_respuestas
  for insert to anon, authenticated
  with check (
    pid ~ '^[A-Za-z0-9_-]{4,40}$'
    and tipo in ('asistencia','expectativa','voto','registro','raiz','circulos','nudges','escalar','contrato','firma','compromiso')
    and (grupo is null or grupo in (1, 2))
    and (nombre is null or char_length(nombre) <= 80)
    and pg_column_size(datos) < 40000
    and public.accionlab_sala_abierta(sala)
  );
drop policy if exists accionlab_respuestas_leer on public.accionlab_respuestas;
create policy accionlab_respuestas_leer on public.accionlab_respuestas
  for select to authenticated using (public.es_admin() or public.es_equipo());
drop policy if exists accionlab_respuestas_borrar on public.accionlab_respuestas;
create policy accionlab_respuestas_borrar on public.accionlab_respuestas
  for delete to authenticated using (public.es_admin() or public.es_equipo());

-- 3. Lo que ve cada celular de su sala (sin nombres de quienes votan)
create or replace function public.accionlab_estado(p_sala text, p_pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ctl accionlab_control; r jsonb;
begin
  select * into ctl from accionlab_control where sala = p_sala;
  if not found then return jsonb_build_object('error', 'sala'); end if;
  with ult as (            -- última respuesta de cada persona por tipo
    select distinct on (pid, tipo) * from accionlab_respuestas
    where sala = p_sala order by pid, tipo, creado_en desc
  ), votos as (
    select x::int as n, count(*) as cnt
    from ult, jsonb_array_elements_text(coalesce(ult.datos -> 'prioritarias', '[]'::jsonb)) x
    where ult.tipo = 'voto' group by 1
  ), top3 as (
    select n, cnt from votos order by cnt desc, n limit 3
  ), lider as (            -- líder de cada grupo: el último que se registró como líder
    select distinct on (grupo) grupo, pid, nombre from accionlab_respuestas
    where sala = p_sala and tipo = 'registro' and coalesce((datos ->> 'lider')::boolean, false)
    order by grupo, creado_en desc
  ), grp as (              -- lo último que guardó cada grupo en cada paso
    select distinct on (grupo, tipo) grupo, tipo, datos from accionlab_respuestas
    where sala = p_sala and tipo in ('raiz', 'circulos', 'nudges', 'escalar')
    order by grupo, tipo, creado_en desc
  )
  select jsonb_build_object(
    'actual', ctl.actual,
    'sombras', coalesce(to_jsonb(ctl.sombras), (select coalesce(jsonb_agg(n order by cnt desc, n), '[]'::jsonb) from top3)),
    'votos', (select count(*) from ult where tipo = 'voto'),
    'expectativas', (select count(*) from ult where tipo = 'expectativa'),
    'lideres', (select coalesce(jsonb_object_agg(grupo::text, jsonb_build_object('pid', pid, 'nombre', nombre)), '{}'::jsonb) from lider),
    'grupos', (select coalesce(jsonb_object_agg(grupo::text || '|' || tipo, datos), '{}'::jsonb) from grp),
    'mio', (select coalesce(jsonb_agg(distinct tipo), '[]'::jsonb) from ult where pid = p_pid),
    'mi_grupo', (select grupo from accionlab_respuestas where sala = p_sala and pid = p_pid and tipo = 'registro' order by creado_en desc limit 1),
    'contrato', (select datos from accionlab_respuestas where sala = p_sala and tipo = 'contrato' order by creado_en desc limit 1),
    'firmas', (select count(distinct pid) from accionlab_respuestas where sala = p_sala and tipo = 'firma')
  ) into r;
  return r;
end $$;
grant execute on function public.accionlab_estado(text, text) to anon, authenticated;
