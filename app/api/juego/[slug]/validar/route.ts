import { accesoTablero, esEquipo, falla, mismoOrigen, responder } from "@/lib/juego-servidor";
import { BUCKET_EVIDENCIAS, ESTADOS_EVIDENCIA, type EstadoEvidencia } from "@/lib/juego";

/**
 * Validación de evidencias, desde el tablero de validación del juego.
 *
 *   GET  ?tablero=<slug del tablero de validación>&estado=pendiente|aprobada|devuelta|todas
 *        -> { evidencias: [...con `imagen`, un enlace firmado de 1 hora], yo, equipo }
 *   POST { tablero, id, decision: "aprobada" | "devuelta", comentario }
 *        -> la evidencia actualizada; 409 si otra persona ya la había revisado
 *
 * Puede validar quien ve ese tablero (los permisos de Datta). Nadie valida su
 * propia evidencia, salvo el equipo de Plurum cuando prueba.
 */

export const dynamic = "force-dynamic";

const COLUMNAS =
  "id, user_id, correo, nombre, filial, rol, etapa, reto, titulo, codigo, nota, segundos, archivo, estado, comentario, revisado_por, enviado_en, revisado_en";

type Fila = {
  id: number;
  user_id: string;
  archivo: string | null;
  estado: string;
  [k: string]: unknown;
};

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(request.url);
  const a = await accesoTablero(slug, "validacion", url.searchParams.get("tablero"));
  if ("error" in a) return a.error;

  const pedido = url.searchParams.get("estado") ?? "pendiente";
  let consulta = a.admin.from("juego_evidencias").select(COLUMNAS).eq("slug", slug).neq("estado", "reemplazada");
  if ((ESTADOS_EVIDENCIA as readonly string[]).includes(pedido)) consulta = consulta.eq("estado", pedido);
  const { data, error } = await consulta.order("enviado_en", { ascending: pedido === "pendiente" }).limit(600);
  if (error) return falla(error.message);

  const filas = (data ?? []) as Fila[];
  const rutas = filas.map((f) => f.archivo).filter((r): r is string => !!r);
  const firmadas = new Map<string, string>();
  if (rutas.length) {
    const { data: urls, error: errorUrls } = await a.admin.storage
      .from(BUCKET_EVIDENCIAS)
      .createSignedUrls(rutas, 60 * 60);
    if (errorUrls) return falla(errorUrls.message);
    for (const u of urls ?? []) if (u.path && u.signedUrl) firmadas.set(u.path, u.signedUrl);
  }

  const equipo = await esEquipo(a.supabase);
  return responder({
    evidencias: filas.map(({ user_id, archivo, ...resto }) => ({
      ...resto,
      propia: user_id === a.user.id,
      imagen: archivo ? (firmadas.get(archivo) ?? null) : null,
    })),
    yo: a.user.email ?? null,
    equipo,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!mismoOrigen(request)) return responder({ error: "Origen no permitido" }, 403);

  let cuerpo: { tablero?: unknown; id?: unknown; decision?: unknown; comentario?: unknown };
  try {
    cuerpo = await request.json();
  } catch {
    return responder({ error: "Cuerpo inválido" }, 400);
  }
  const a = await accesoTablero(slug, "validacion", typeof cuerpo.tablero === "string" ? cuerpo.tablero : null);
  if ("error" in a) return a.error;

  const id = Number(cuerpo.id);
  const decision = cuerpo.decision as EstadoEvidencia;
  const comentario =
    typeof cuerpo.comentario === "string" && cuerpo.comentario.trim() ? cuerpo.comentario.trim().slice(0, 1000) : null;
  if (!Number.isInteger(id) || id <= 0) return responder({ error: "Evidencia inválida" }, 400);
  if (decision !== "aprobada" && decision !== "devuelta") return responder({ error: "Decisión inválida" }, 400);
  if (decision === "devuelta" && !comentario) {
    return responder({ error: "Escribe qué tiene que corregir la persona" }, 400);
  }

  const { data: actual, error } = await a.admin
    .from("juego_evidencias")
    .select("id, user_id, estado")
    .eq("id", id)
    .eq("slug", slug)
    .maybeSingle<{ id: number; user_id: string; estado: string }>();
  if (error) return falla(error.message);
  if (!actual) return responder({ error: "No existe esa evidencia" }, 404);
  if (actual.user_id === a.user.id && !(await esEquipo(a.supabase))) {
    return responder({ error: "No puedes validar tu propia evidencia" }, 403);
  }

  const { data, error: errorCambio } = await a.admin
    .from("juego_evidencias")
    .update({ estado: decision, comentario, revisado_por: a.user.email ?? null, revisado_en: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "pendiente")
    .select(COLUMNAS);
  if (errorCambio) return falla(errorCambio.message);
  if (!data || data.length === 0) {
    return responder({ error: "Otra persona ya revisó esta evidencia (o la reemplazó una nueva)", estado: actual.estado }, 409);
  }
  const { user_id, archivo, ...resto } = data[0] as Fila;
  return responder({ ...resto, propia: user_id === a.user.id, tieneImagen: !!archivo });
}
