import { accesoTablero, falla, responder, tableroDeJuego } from "@/lib/juego-servidor";
import { ultimaPorReto, type Resumen } from "@/lib/juego";

/**
 * Avance de quienes tienen el juego, para el tablero de seguimiento.
 *
 *   GET ?tablero=<slug del tablero de seguimiento>
 *       -> { personas: [...], generado_en }
 *
 * Participan las cuentas asignadas al cliente del juego que lo pueden ver
 * (sin tableros marcados en ese cliente, o con el juego marcado). Solo avance:
 * cuentas invitadas y activas, etapas selladas, retos y prácticas.
 */

export const dynamic = "force-dynamic";

const PAGINA = 1000;

/** Lee todas las filas de una consulta, de mil en mil (Supabase corta en mil). */
async function todas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await pagina(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) return filas;
  }
}

type Cuenta = {
  id: string;
  email?: string;
  invited_at?: string;
  created_at: string;
  email_confirmed_at?: string;
  last_sign_in_at?: string;
};

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await accesoTablero(slug, "seguimiento", new URL(request.url).searchParams.get("tablero"));
  if ("error" in a) return a.error;
  const admin = a.admin;

  try {
    const juego = await tableroDeJuego(admin, slug);
    if (!juego?.cliente_id) return responder({ personas: [], generado_en: new Date().toISOString() });
    const cliente = juego.cliente_id;

    // Cuentas del cliente del juego.
    const asignadas = await todas<{ user_id: string }>((d, h) =>
      admin.from("usuario_clientes").select("user_id").eq("cliente_id", cliente).order("user_id").range(d, h),
    );

    // Tableros marcados por persona dentro de ese cliente. Si la tabla todavía
    // no existe (falta scripts/tableros_por_usuario.sql), nadie tiene marcas.
    const conMarcas = new Set<string>();
    const conJuego = new Set<string>();
    const { data: delCliente } = await admin.from("dashboards").select("id").eq("cliente_id", cliente);
    const idsCliente = (delCliente ?? []).map((t: { id: number }) => t.id);
    if (idsCliente.length) {
      try {
        const marcas = await todas<{ user_id: string; dashboard_id: number }>((d, h) =>
          admin.from("usuario_tableros").select("user_id, dashboard_id").in("dashboard_id", idsCliente).order("user_id").range(d, h),
        );
        for (const m of marcas) {
          conMarcas.add(m.user_id);
          if (m.dashboard_id === juego.id) conJuego.add(m.user_id);
        }
      } catch {
        // sin marcas
      }
    }
    const participantes = new Set(
      asignadas.map((f) => f.user_id).filter((id) => !conMarcas.has(id) || conJuego.has(id)),
    );

    // Datos de cada cuenta: invitación, activación y último ingreso.
    const cuentas = new Map<string, Cuenta>();
    for (let pagina = 1; ; pagina++) {
      const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: PAGINA });
      if (error) throw new Error(error.message);
      for (const u of data.users) if (participantes.has(u.id)) cuentas.set(u.id, u as Cuenta);
      if (data.users.length < PAGINA) break;
    }

    const progreso = await todas<{ user_id: string; resumen: Resumen; actualizado_en: string }>((d, h) =>
      admin.from("juego_progreso").select("user_id, resumen, actualizado_en").eq("slug", slug).order("user_id").range(d, h),
    );
    const porPersona = new Map(progreso.map((p) => [p.user_id, p]));

    const evidencias = await todas<{ user_id: string; reto: string; estado: string; enviado_en: string }>((d, h) =>
      admin
        .from("juego_evidencias")
        .select("user_id, reto, estado, enviado_en")
        .eq("slug", slug)
        .neq("estado", "reemplazada")
        .order("id")
        .range(d, h),
    );
    const evPorPersona = new Map<string, typeof evidencias>();
    for (const e of evidencias) {
      const lista = evPorPersona.get(e.user_id) ?? [];
      lista.push(e);
      evPorPersona.set(e.user_id, lista);
    }

    const personas = [...participantes].map((id) => {
      const c = cuentas.get(id);
      const p = porPersona.get(id);
      const ultimas = ultimaPorReto(evPorPersona.get(id) ?? []);
      const cuenta = (estado: string) => ultimas.filter((e) => e.estado === estado).length;
      const correo = c?.email ?? null;
      return {
        correo,
        interno: !!correo && /@plurum\.co$/i.test(correo),
        cuenta: c?.email_confirmed_at || c?.last_sign_in_at ? "activa" : "invitada",
        invitado_en: c?.invited_at ?? c?.created_at ?? null,
        activo_en: c?.email_confirmed_at ?? null,
        ultimo_ingreso: c?.last_sign_in_at ?? null,
        juego: p?.resumen ?? null,
        guardado_en: p?.actualizado_en ?? null,
        evidencias: { pendientes: cuenta("pendiente"), aprobadas: cuenta("aprobada"), devueltas: cuenta("devuelta") },
      };
    });

    personas.sort((x, y) => (x.correo ?? "").localeCompare(y.correo ?? ""));
    return responder({ personas, generado_en: new Date().toISOString() });
  } catch (e) {
    return falla(e instanceof Error ? e.message : String(e));
  }
}
