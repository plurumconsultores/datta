"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  claveDeError,
  leerCampos,
  olvidarCorreo,
  problemaConClave,
  recordarCorreo,
  type CodigoError,
} from "@/lib/acceso";

/**
 * Paso 1: pide a Supabase que envíe un código al correo (plantilla "Reset
 * password"). Sirve también a quien no alcanzó a usar su invitación a tiempo.
 *
 * Para no revelar qué correos tienen cuenta, siempre se pasa al paso 2 con el
 * mismo aviso. El único error que se muestra es el de pedir códigos muy
 * seguido, que no dice nada sobre la cuenta. Los demás quedan en el registro
 * del servidor (sin el correo), para poder revisarlos.
 */
export async function pedirCodigo(formData: FormData) {
  const { email } = leerCampos(formData);
  if (!email) redirect("/recuperar?error=faltan");
  await recordarCorreo(email);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);

  if (error) {
    if (claveDeError(error) === "espera") redirect("/recuperar?error=espera");
    console.error("recuperar: no se pudo enviar el código:", error.code ?? error.message);
  }

  redirect("/recuperar?paso=codigo");
}

/** Paso 2: valida el código (tipo "recovery") y guarda la contraseña nueva. */
export async function cambiarClave(formData: FormData) {
  const { email, codigo, password, confirmar } = leerCampos(formData);
  if (email) await recordarCorreo(email);

  const volver = (error: CodigoError) => redirect(`/recuperar?paso=codigo&error=${error}`);

  if (!email || !codigo || !password) volver("faltan");
  const problema = problemaConClave(password, confirmar);
  if (problema) volver(problema);

  const supabase = await createClient();

  const { error } = await supabase.auth.verifyOtp({ email, token: codigo, type: "recovery" });
  if (error) volver(claveDeError(error));

  // Con el código ya gastado, si la contraseña no se puede guardar la persona
  // sigue en /activar?paso=clave, donde solo la escribe otra vez.
  const { error: errorClave } = await supabase.auth.updateUser({ password });
  if (errorClave) redirect(`/activar?paso=clave&error=${claveDeError(errorClave)}`);

  await olvidarCorreo();
  revalidatePath("/", "layout");
  redirect("/");
}
