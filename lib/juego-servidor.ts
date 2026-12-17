import "server-only";

import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { esJuego, tableroDelJuego, type TipoTablero } from "@/lib/juego";

/**
 * Permisos de las rutas /api/juego/[slug]. Mismo patrón que las herramientas
 * editables: primero se comprueba con la sesión de la persona (RLS de
 * `dashboards`) que puede ver el tablero; después lee y escribe el servidor
 * con la llave secreta, porque las tablas del juego no tienen políticas
 * abiertas.
 */

const SIN_CACHE = { "Cache-Control": "no-store" };

export const responder = (cuerpo: unknown, status = 200) =>
  NextResponse.json(cuerpo, { status, headers: SIN_CACHE });

export const falla = (mensaje: string) => {
  const aviso = /juego_(progreso|evidencias)|juego-evidencias/.test(mensaje)
    ? "Faltan las tablas del juego: correr scripts/juego.sql en Supabase."
    : mensaje;
  return responder({ error: aviso }, 500);
};

/**
 * Las escrituras solo se aceptan desde páginas de Datta. La cookie de sesión
 * ya no viaja desde otros sitios (SameSite), esto es una barrera más.
 */
export function mismoOrigen(request: Request): boolean {
  const origen = request.headers.get("origin");
  if (!origen) return true;
  try {
    const host = new URL(origen).host;
    const propios = [
      request.headers.get("x-forwarded-host"),
      request.headers.get("host"),
      new URL(request.url).host,
    ];
    return propios.includes(host);
  } catch {
    return false;
  }
}

type Admin = ReturnType<typeof createAdminClient>;
type Sesion = Awaited<ReturnType<typeof createClient>>;

export type Acceso = {
  user: User;
  supabase: Sesion;
  admin: Admin;
  tablero: { id: number; cliente_id: number | null };
};

/** La persona tiene sesión y puede ver el tablero `slug`. */
export async function acceso(slug: string): Promise<{ error: NextResponse } | Acceso> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: responder({ error: "Sin sesión" }, 401) };

  // RLS decide: si la persona no tiene el tablero, no hay fila.
  const { data: tablero } = await supabase
    .from("dashboards")
    .select("id, cliente_id")
    .eq("slug", slug)
    .maybeSingle<{ id: number; cliente_id: number | null }>();
  if (!tablero) return { error: responder({ error: "No encontrado" }, 404) };

  return { user, supabase, admin: createAdminClient(), tablero };
}

/** Para jugar: el slug tiene que ser un juego y la persona tiene que verlo. */
export async function accesoJuego(slug: string) {
  if (!esJuego(slug)) return { error: responder({ error: "No encontrado" }, 404) };
  return acceso(slug);
}

/**
 * Para validar o seguir un juego: el tablero que pregunta tiene que ser de los
 * de ese juego, y la persona tiene que poder verlo.
 */
export async function accesoTablero(juego: string, tipo: TipoTablero, tablero: string | null) {
  if (!tableroDelJuego(juego, tipo, tablero)) return { error: responder({ error: "No encontrado" }, 404) };
  return acceso(tablero as string);
}

/** ¿Es del equipo de Plurum (rol admin o analista)? */
export async function esEquipo(supabase: Sesion): Promise<boolean> {
  const { data } = await supabase.rpc("puede_ver_todo");
  return data === true;
}

/** Tablero del juego (con la llave secreta): id y cliente. */
export async function tableroDeJuego(admin: Admin, slug: string) {
  const { data } = await admin
    .from("dashboards")
    .select("id, cliente_id")
    .eq("slug", slug)
    .maybeSingle<{ id: number; cliente_id: number | null }>();
  return data ?? null;
}
