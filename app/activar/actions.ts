"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  claveDeError,
  leerCampos,
  olvidarCorreo,
  problemaConClave,
  recienActivada,
  recordarCorreo,
  type CodigoError,
} from "@/lib/acceso";

/**
 * Activa una cuenta invitada: valida el código del correo de invitación (tipo
 * "invite") y guarda la contraseña que la persona elige.
 *
 * Se usa un código y no un enlace porque los filtros del correo corporativo
 * (por ejemplo, Safe Links de Microsoft) abren los enlaces para revisarlos y
 * pueden gastarlos antes de que la persona haga clic.
 */
export async function activar(formData: FormData) {
  const { email, codigo, password, confirmar } = leerCampos(formData);
  if (email) await recordarCorreo(email);

  const volver = (error: CodigoError) => redirect(`/activar?error=${error}`);

  // Lo que se puede revisar sin gastar el código, se revisa primero.
  if (!email || !codigo || !password) volver("faltan");
  const problema = problemaConClave(password, confirmar);
  if (problema) volver(problema);

  const supabase = await createClient();

  const { error } = await supabase.auth.verifyOtp({ email, token: codigo, type: "invite" });
  if (error) {
    const clave = claveDeError(error);
    if (clave !== "codigo") volver(clave);
    // El código no sirvió. Si en este navegador ya está la sesión de esa cuenta,
    // recién activada (la persona volvió atrás o envió otra vez), no es un
    // error: su cuenta ya quedó lista y se le muestra así.
    const { data } = await supabase.auth.getUser();
    if (recienActivada(data.user, email)) redirect("/activar?paso=listo");
    volver("invitacion");
  }

  // verifyOtp dejó la sesión abierta; con ella se guarda la contraseña. Si eso
  // falla, el código ya se gastó: la persona sigue en el paso de la clave.
  const { error: errorClave } = await supabase.auth.updateUser({ password });
  if (errorClave) redirect(`/activar?paso=clave&error=${claveDeError(errorClave)}`);

  await olvidarCorreo();
  revalidatePath("/", "layout");
  redirect("/activar?paso=listo");
}

/**
 * Paso de rescate: la persona ya validó su código (tiene sesión), pero la
 * contraseña no se pudo guardar. Aquí solo la escribe otra vez.
 */
export async function fijarClave(formData: FormData) {
  const { password, confirmar } = leerCampos(formData);

  const volver = (error: CodigoError) => redirect(`/activar?paso=clave&error=${error}`);

  if (!password) volver("faltan");
  const problema = problemaConClave(password, confirmar);
  if (problema) volver(problema);

  const supabase = await createClient();

  // Sin sesión, Supabase responde que falta la sesión: se le pide otro código.
  const { error } = await supabase.auth.updateUser({ password });
  if (error) volver(claveDeError(error));

  await olvidarCorreo();
  revalidatePath("/", "layout");
  redirect("/activar?paso=listo");
}
