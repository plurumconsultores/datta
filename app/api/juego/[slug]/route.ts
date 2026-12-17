import { accesoJuego, falla, mismoOrigen, responder } from "@/lib/juego-servidor";
import { resumir } from "@/lib/juego";

/**
 * Avance de la persona en un juego (una fila por juego y usuario).
 *
 *   GET                     -> { datos, version, actualizado_en }
 *   POST { datos, base }    -> { version, actualizado_en }
 *                              409 { conflicto, datos, version } si otro
 *                              dispositivo guardó después de `base`
 *   DELETE                  -> borra el avance (Ajustes > empezar de nuevo)
 *
 * El juego también recibe su avance al abrirse, dentro de window.DATTA
 * (ver /d/[slug]/raw), así no espera a esta ruta para arrancar.
 */

export const dynamic = "force-dynamic";

const TOPE_CUERPO = 300_000; // una partida completa ocupa unos 4 KB

type Fila = { datos: Record<string, unknown> | null; version: number; actualizado_en: string | null };

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await accesoJuego(slug);
  if ("error" in a) return a.error;

  const { data, error } = await a.admin
    .from("juego_progreso")
    .select("datos, version, actualizado_en")
    .eq("slug", slug)
    .eq("user_id", a.user.id)
    .maybeSingle<Fila>();
  if (error) return falla(error.message);
  return responder(data ?? { datos: null, version: 0, actualizado_en: null });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!mismoOrigen(request)) return responder({ error: "Origen no permitido" }, 403);
  const a = await accesoJuego(slug);
  if ("error" in a) return a.error;

  const crudo = await request.text();
  if (crudo.length > TOPE_CUERPO) return responder({ error: "La partida es demasiado grande" }, 413);

  let cuerpo: { datos?: unknown; base?: unknown };
  try {
    cuerpo = JSON.parse(crudo);
  } catch {
    return responder({ error: "Cuerpo inválido" }, 400);
  }
  const datos = cuerpo.datos;
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
    return responder({ error: "Falta la partida" }, 400);
  }
  const base = Number.isInteger(cuerpo.base) && (cuerpo.base as number) > 0 ? (cuerpo.base as number) : 0;

  const fila = {
    correo: a.user.email ?? null,
    datos,
    resumen: resumir(datos),
    actualizado_en: new Date().toISOString(),
  };

  const tabla = () => a.admin.from("juego_progreso");
  const insertar = async () => {
    const { error } = await tabla().insert({ slug, user_id: a.user.id, version: 1, ...fila });
    return error;
  };

  if (base === 0) {
    const error = await insertar();
    if (!error) return responder({ version: 1, actualizado_en: fila.actualizado_en });
    if (error.code !== "23505") return falla(error.message); // 23505: ya existía
  } else {
    const { data, error } = await tabla()
      .update({ ...fila, version: base + 1 })
      .eq("slug", slug)
      .eq("user_id", a.user.id)
      .eq("version", base)
      .select("version");
    if (error) return falla(error.message);
    if (data && data.length > 0) return responder({ version: base + 1, actualizado_en: fila.actualizado_en });
  }

  // Otro dispositivo guardó en medio (o la partida se borró): se devuelve lo
  // que hay y el juego decide con cuál quedarse.
  const { data: actual, error } = await tabla()
    .select("datos, version, actualizado_en")
    .eq("slug", slug)
    .eq("user_id", a.user.id)
    .maybeSingle<Fila>();
  if (error) return falla(error.message);
  if (!actual) {
    const error2 = await insertar();
    if (!error2) return responder({ version: 1, actualizado_en: fila.actualizado_en });
    return falla(error2.message);
  }
  return responder({ conflicto: true, ...actual }, 409);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!mismoOrigen(request)) return responder({ error: "Origen no permitido" }, 403);
  const a = await accesoJuego(slug);
  if ("error" in a) return a.error;

  // Las evidencias no se borran: son el registro de lo que la persona hizo en Ariba.
  const { error } = await a.admin.from("juego_progreso").delete().eq("slug", slug).eq("user_id", a.user.id);
  if (error) return falla(error.message);
  return responder({ ok: true });
}
