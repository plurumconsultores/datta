-- =====================================================================
-- Juegos en Datta (p. ej. Vamos Ariba, de GEB · Abastecimiento).
-- Avance de cada jugador y evidencias de las prácticas, con sus capturas.
-- Correr UNA vez en Supabase > SQL Editor. Se puede volver a correr sin daño.
-- Lo usan /d/[slug]/raw y las rutas de /api/juego/[slug] (ver lib/juego.ts).
-- =====================================================================

-- 1. Avance: una fila por juego y persona. `datos` es la partida completa;
--    `resumen` es lo poco que necesita el tablero de seguimiento.
create table if not exists public.juego_progreso (
  slug            text not null,
  user_id         uuid not null references auth.users(id) on delete cascade,
  correo          text,
  datos           jsonb not null,
  resumen         jsonb not null default '{}'::jsonb,
  version         integer not null default 1,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  primary key (slug, user_id)
);

-- 2. Evidencias: cada envío es una fila. Si la persona vuelve a enviar el
--    mismo reto mientras espera revisión, la anterior queda 'reemplazada'.
create table if not exists public.juego_evidencias (
  id            bigint generated always as identity primary key,
  slug          text not null,
  user_id       uuid not null references auth.users(id) on delete cascade,
  correo        text,
  nombre        text,
  filial        text,
  rol           text,
  etapa         smallint not null,
  reto          text not null,
  titulo        text,
  codigo        text,
  nota          text,
  segundos      integer,
  archivo       text,
  estado        text not null default 'pendiente',
  comentario    text,
  revisado_por  text,
  enviado_en    timestamptz not null default now(),
  revisado_en   timestamptz,
  constraint juego_evidencias_estado_chk
    check (estado in ('pendiente', 'aprobada', 'devuelta', 'reemplazada'))
);

create index if not exists juego_evidencias_slug_estado
  on public.juego_evidencias (slug, estado, enviado_en);
create index if not exists juego_evidencias_slug_usuario
  on public.juego_evidencias (slug, user_id, reto, enviado_en desc);

-- 3. Sin políticas: el navegador no las lee ni las escribe. Solo el servidor
--    (/api/juego/...) con la llave secreta, después de comprobar con la
--    sesión de la persona que puede ver el tablero.
alter table public.juego_progreso   enable row level security;
alter table public.juego_evidencias enable row level security;
revoke all on public.juego_progreso, public.juego_evidencias from anon, authenticated;

-- 4. Capturas de las evidencias: bucket PRIVADO. Sube el servidor y, para
--    quien valida, firma enlaces que vencen en una hora. Sin políticas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('juego-evidencias', 'juego-evidencias', false, 4194304,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
