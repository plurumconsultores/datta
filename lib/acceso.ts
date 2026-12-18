import { cookies } from "next/headers";

/**
 * Reglas compartidas del ingreso con código: activar una cuenta invitada
 * (/activar) y recuperar la contraseña (/recuperar). Van aparte de las
 * pantallas para que las Server Actions no carguen componentes.
 */

/** Largo mínimo de las contraseñas que se crean en Datta. */
export const LARGO_MINIMO_CLAVE = 8;

/**
 * Mensajes de error de estas pantallas. En la URL viaja solo la clave (por
 * ejemplo ?error=codigo), nunca el texto: así nadie puede armar un enlace que
 * muestre un mensaje inventado dentro de Datta.
 */
export const MENSAJES_ERROR = {
  faltan: "Completa todos los campos.",
  corta: `La contraseña debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`,
  distintas: "Las dos contraseñas no coinciden.",
  codigo: "El código no es válido o ya venció. Revísalo o pide uno nuevo.",
  invitacion:
    "El código no coincide con ese correo o ya se usó. Escribe el correo tal como aparece en la invitación y el código del último correo que te llegó.",
  espera: "Por seguridad, espera un minuto antes de pedir otro código.",
  igual: "La contraseña nueva debe ser distinta de la anterior.",
  debil: "Esa contraseña es muy fácil de adivinar. Elige otra.",
  sesion: "Pasó demasiado tiempo desde que validaste el código. Pide uno nuevo.",
  error: "No pudimos completar este paso. Inténtalo otra vez en unos minutos.",
} as const;

export type CodigoError = keyof typeof MENSAJES_ERROR;

/** El mensaje de la clave que llegó en la URL; una clave desconocida da el genérico. */
export function mensajeDeError(clave: string | undefined): string | null {
  if (!clave) return null;
  return Object.hasOwn(MENSAJES_ERROR, clave)
    ? MENSAJES_ERROR[clave as CodigoError]
    : MENSAJES_ERROR.error;
}

/** Traduce un error de Supabase Auth a una de las claves de arriba. */
export function claveDeError(error: { code?: string; message: string }): CodigoError {
  const codigo = error.code ?? "";
  const texto = error.message;
  if (codigo.startsWith("over_") || /rate limit|only request this after/i.test(texto)) return "espera";
  if (codigo === "otp_expired" || /expired|invalid/i.test(texto)) return "codigo";
  if (codigo === "same_password" || /different from the old/i.test(texto)) return "igual";
  if (codigo === "weak_password" || /password/i.test(texto)) return "debil";
  if (codigo === "session_not_found" || /session/i.test(texto)) return "sesion";
  return "error";
}

/** Lee el formulario con la misma limpieza del login. */
export function leerCampos(formData: FormData) {
  return {
    // Espacios invisibles del autocompletado y mayúsculas, fuera.
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    // El código se puede pegar con espacios; se quitan.
    codigo: String(formData.get("codigo") ?? "").replace(/\s+/g, ""),
    // La contraseña no se toca: los espacios pueden ser parte de ella.
    password: String(formData.get("password") ?? ""),
    confirmar: String(formData.get("confirmar") ?? ""),
  };
}

/** Lo que se puede revisar de la contraseña antes de gastar un código. */
export function problemaConClave(password: string, confirmar: string): CodigoError | null {
  if (password.length < LARGO_MINIMO_CLAVE) return "corta";
  if (password !== confirmar) return "distintas";
  return null;
}

/**
 * Minutos en los que una cuenta recién activada cuenta como "ya activada" si
 * la persona envía otra vez el formulario desde el mismo navegador (botón
 * atrás, recargar): en vez del error de código usado, ve que su cuenta quedó
 * lista. Se exige que sea reciente para no confundir a quien tiene abierta
 * otra cuenta suya, activada hace tiempo, con el mismo correo.
 */
export const MINUTOS_RECIEN_ACTIVADA = 30;

/** ¿La sesión abierta es de ese correo y la cuenta se activó hace poco? */
export function recienActivada(
  usuario: { email?: string | null; email_confirmed_at?: string | null } | null | undefined,
  email: string,
  ahora: number = Date.now(),
): boolean {
  if (!usuario?.email || usuario.email.toLowerCase() !== email) return false;
  const activada = Date.parse(usuario.email_confirmed_at ?? "");
  return Number.isFinite(activada) && ahora - activada <= MINUTOS_RECIEN_ACTIVADA * 60_000;
}

/*
 * El correo que la persona escribió se guarda una hora en una cookie, para no
 * pedírselo otra vez si algo falla o al pasar al siguiente paso. Va en una
 * cookie y no en la URL para que no quede en el historial del navegador ni en
 * los registros del servidor.
 */
const COOKIE_CORREO = "datta_acceso_correo";

export async function recordarCorreo(email: string) {
  (await cookies()).set(COOKIE_CORREO, email, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60,
  });
}

export async function correoRecordado(): Promise<string> {
  return (await cookies()).get(COOKIE_CORREO)?.value ?? "";
}

export async function olvidarCorreo() {
  (await cookies()).delete(COOKIE_CORREO);
}
