/**
 * Juegos que viven en Datta como tableros nativos (por ahora, Vamos Ariba de
 * GEB · Abastecimiento) y los tableros que trabajan con sus datos.
 *
 * - El juego guarda la partida de cada persona en `juego_progreso`, así sigue
 *   igual en el celular y en el computador.
 * - Las evidencias de las prácticas van a `juego_evidencias` y sus capturas al
 *   bucket privado `juego-evidencias`.
 * - El tablero de validación aprueba o devuelve evidencias; el de seguimiento
 *   muestra el avance. Cada uno tiene que estar en la lista de su juego: así
 *   un tablero cualquiera no puede pedir los datos de un juego ajeno.
 *
 * Funciones puras, sin Supabase: se pueden probar sueltas. Ver
 * scripts/juego.sql y las rutas de /api/juego/[slug].
 */

export type TipoTablero = "validacion" | "seguimiento";

type Juego = {
  nombre: string;
  /** Tableros que pueden validar evidencias de este juego. */
  validacion: string[];
  /** Tableros que pueden leer el avance de este juego. */
  seguimiento: string[];
};

export const JUEGOS: Record<string, Juego> = {
  "vamos-ariba": {
    nombre: "Vamos Ariba",
    validacion: ["vamos-ariba-validacion"],
    seguimiento: ["vamos-ariba-seguimiento"],
  },
};

export const BUCKET_EVIDENCIAS = "juego-evidencias";

export const esJuego = (slug: string) => Object.hasOwn(JUEGOS, slug);

/** ¿Este tablero es de los que pueden validar o seguir este juego? */
export function tableroDelJuego(juego: string, tipo: TipoTablero, tablero: string | null): boolean {
  if (!tablero || !esJuego(juego)) return false;
  return JUEGOS[juego][tipo].includes(tablero);
}

/** Juegos cuya validación o seguimiento hace este tablero (normalmente uno). */
export function juegosDelTablero(tablero: string): { juego: string; tipo: TipoTablero }[] {
  const lista: { juego: string; tipo: TipoTablero }[] = [];
  for (const [juego, cfg] of Object.entries(JUEGOS)) {
    if (cfg.validacion.includes(tablero)) lista.push({ juego, tipo: "validacion" });
    if (cfg.seguimiento.includes(tablero)) lista.push({ juego, tipo: "seguimiento" });
  }
  return lista;
}

/** Lo que el seguimiento necesita de una partida, sin leer la partida entera. */
export type Resumen = {
  empezo: boolean;
  nombre: string | null;
  filial: string | null;
  rol: string | null;
  /** Etapas selladas (0 = etapa 2 del juego, la primera con retos). */
  etapas: number[];
  /** Partes de reto terminadas: preguntas y retos de proceso. */
  partes: number;
  practicasEnviadas: number;
  practicasValidadas: number;
  puntos: number;
  /** Última vez que la persona jugó, según su dispositivo (ISO). */
  ultimaJugada: string | null;
};

const texto = (v: unknown, max = 80): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

const numero = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

const objeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Saca el resumen de una partida del juego. Tolera partidas viejas o incompletas. */
export function resumir(datos: unknown): Resumen {
  const s = objeto(datos) ?? {};
  const etapas: number[] = [];
  let partes = 0;
  let practicasEnviadas = 0;
  let practicasValidadas = 0;

  const st = objeto(s.st) ?? {};
  for (const [clave, valor] of Object.entries(st)) {
    const etapa = objeto(valor);
    const i = Number(clave);
    if (!etapa || !Number.isInteger(i) || i < 0 || i > 50) continue;
    if (etapa.stamp) etapas.push(i);
    const p = Array.isArray(etapa.p) ? etapa.p : [];
    for (const k of [0, 1]) if (objeto(p[k])?.done) partes++;
    const evs = objeto(etapa.evs) ?? {};
    for (const ev of Object.values(evs)) {
      const e = objeto(ev);
      if (!e) continue;
      practicasEnviadas++;
      if (e.status === "ok") practicasValidadas++;
    }
  }

  const t = numero(s._t);
  return {
    empezo: Boolean(s.started),
    nombre: texto(s.name, 40),
    filial: texto(s.filial),
    rol: texto(s.rol),
    etapas: etapas.sort((a, b) => a - b),
    partes,
    practicasEnviadas,
    practicasValidadas,
    puntos: Math.round(numero(s.pts)),
    ultimaJugada: t > 0 ? new Date(t).toISOString() : null,
  };
}

/** Datos de una evidencia que manda el juego, ya limpios. */
export type EvidenciaNueva = {
  etapa: number;
  reto: string;
  titulo: string | null;
  codigo: string | null;
  nota: string | null;
  segundos: number | null;
  nombre: string | null;
  filial: string | null;
  rol: string | null;
};

const RETO_VALIDO = /^[A-Za-z0-9._-]{1,20}$/;

/** Valida los campos del formulario de evidencia. Devuelve el error o los datos. */
export function leerEvidencia(campo: (k: string) => unknown): { error: string } | { datos: EvidenciaNueva } {
  const etapa = Number(campo("etapa"));
  const reto = String(campo("reto") ?? "").trim();
  const seg = Number(campo("segundos"));
  if (!Number.isInteger(etapa) || etapa < 0 || etapa > 20) return { error: "Etapa inválida" };
  if (!RETO_VALIDO.test(reto)) return { error: "Reto inválido" };
  return {
    datos: {
      etapa,
      reto,
      titulo: texto(campo("titulo"), 200),
      codigo: texto(campo("codigo"), 80),
      nota: texto(campo("nota"), 500),
      segundos: Number.isInteger(seg) && seg >= 0 && seg < 864000 ? seg : null,
      nombre: texto(campo("nombre"), 40),
      filial: texto(campo("filial")),
      rol: texto(campo("rol")),
    },
  };
}

export const ESTADOS_EVIDENCIA = ["pendiente", "aprobada", "devuelta"] as const;
export type EstadoEvidencia = (typeof ESTADOS_EVIDENCIA)[number];

/** De varias evidencias de la misma persona y reto, la última que cuenta. */
export function ultimaPorReto<T extends { reto: string; enviado_en: string; estado: string }>(lista: T[]): T[] {
  const porReto = new Map<string, T>();
  for (const e of lista) {
    if (e.estado === "reemplazada") continue;
    const ya = porReto.get(e.reto);
    if (!ya || e.enviado_en > ya.enviado_en) porReto.set(e.reto, e);
  }
  return [...porReto.values()];
}
