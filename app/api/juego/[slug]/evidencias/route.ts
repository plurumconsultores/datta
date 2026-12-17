import { accesoJuego, falla, mismoOrigen, responder } from "@/lib/juego-servidor";
import { BUCKET_EVIDENCIAS, leerEvidencia, ultimaPorReto } from "@/lib/juego";

/**
 * Evidencias de las prácticas, vistas por quien juega.
 *
 *   GET            -> { evidencias: [{ id, etapa, reto, estado, comentario, codigo, enviado_en, revisado_en }] }
 *                     (la última de cada reto; así el juego sabe qué se aprobó o se devolvió)
 *   POST multipart -> { id, estado: "pendiente", enviado_en }
 *                     campos: etapa, reto, titulo, codigo, nota, segundos, nombre, filial, rol
 *                     y "archivo" (captura, opcional si hay código)
 *
 * La captura va al bucket privado juego-evidencias; nadie la ve sin un enlace
 * firmado que genera el servidor para quien valida.
 */

export const dynamic = "force-dynamic";

const TOPE_ARCHIVO = 4 * 1024 * 1024; // el juego la achica antes; Vercel corta en 4,5 MB
const TIPOS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type Fila = {
  id: number;
  etapa: number;
  reto: string;
  estado: string;
  comentario: string | null;
  codigo: string | null;
  enviado_en: string;
  revisado_en: string | null;
};

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await accesoJuego(slug);
  if ("error" in a) return a.error;

  const { data, error } = await a.admin
    .from("juego_evidencias")
    .select("id, etapa, reto, estado, comentario, codigo, enviado_en, revisado_en")
    .eq("slug", slug)
    .eq("user_id", a.user.id)
    .neq("estado", "reemplazada")
    .order("enviado_en", { ascending: false })
    .limit(500);
  if (error) return falla(error.message);
  return responder({ evidencias: ultimaPorReto((data ?? []) as Fila[]) });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!mismoOrigen(request)) return responder({ error: "Origen no permitido" }, 403);
  const a = await accesoJuego(slug);
  if ("error" in a) return a.error;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return responder({ error: "No llegó el formulario" }, 400);
  }

  const leida = leerEvidencia((k) => form.get(k));
  if ("error" in leida) return responder({ error: leida.error }, 400);
  const ev = leida.datos;

  const archivo = form.get("archivo");
  const hayArchivo = archivo instanceof File && archivo.size > 0;
  if (!hayArchivo && (!ev.codigo || ev.codigo.length < 4)) {
    return responder({ error: "Falta el número de Ariba o la captura" }, 400);
  }

  let ruta: string | null = null;
  if (hayArchivo) {
    const ext = TIPOS[archivo.type];
    if (!ext) return responder({ error: "La captura tiene que ser una imagen JPG, PNG o WEBP" }, 415);
    if (archivo.size > TOPE_ARCHIVO) return responder({ error: "La captura pesa demasiado (máximo 4 MB)" }, 413);
    ruta = `${slug}/${a.user.id}/${ev.etapa}-${ev.reto}-${Date.now()}.${ext}`;
    const { error } = await a.admin.storage
      .from(BUCKET_EVIDENCIAS)
      .upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (error) return falla(`No se pudo guardar la captura en ${BUCKET_EVIDENCIAS}: ${error.message}`);
  }

  // Si ya había una del mismo reto esperando revisión, la nueva la reemplaza.
  const { error: errorPrevia } = await a.admin
    .from("juego_evidencias")
    .update({ estado: "reemplazada" })
    .eq("slug", slug)
    .eq("user_id", a.user.id)
    .eq("reto", ev.reto)
    .eq("estado", "pendiente");
  if (errorPrevia) return falla(errorPrevia.message);

  const { data, error } = await a.admin
    .from("juego_evidencias")
    .insert({ slug, user_id: a.user.id, correo: a.user.email ?? null, archivo: ruta, ...ev })
    .select("id, estado, enviado_en")
    .single<{ id: number; estado: string; enviado_en: string }>();
  if (error) return falla(error.message);
  return responder(data);
}
