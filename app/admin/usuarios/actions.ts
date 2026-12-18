"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const USERS_PATH = "/admin/usuarios";

/** Busca una cuenta por correo (Supabase las lista de a 1000). */
async function buscarCuenta(admin: ReturnType<typeof createAdminClient>, email: string) {
  const buscado = email.toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const cuenta = data.users.find((u) => u.email?.toLowerCase() === buscado);
    if (cuenta || data.users.length < 1000) return cuenta ?? null;
  }
}

export async function createUser(formData: FormData) {
  // Autorización ANTES de tocar el cliente admin o escribir nada.
  await requireAdmin();

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email) {
    redirect(`${USERS_PATH}?error=${encodeURIComponent("El email es obligatorio.")}`);
  }

  const admin = createAdminClient();

  // Marca del correo: "geb" sale con la identidad de Grupo Energía Bogotá y,
  // sin marca, con la de Plurum. Queda en la cuenta, así que también la usan
  // los códigos que la persona pida después en /recuperar.
  const datos = formData.get("marca") === "geb" ? { marca: "geb" } : undefined;

  // Al reenviar la invitación, Supabase no cambia los datos de una cuenta que
  // ya existe: si ya estaba invitada, se le pone la marca antes de reenviar.
  if (!password && datos) {
    const existente = await buscarCuenta(admin, email);
    if (existente) {
      const { error } = await admin.auth.admin.updateUserById(existente.id, {
        user_metadata: { ...existente.user_metadata, ...datos },
      });
      if (error) {
        redirect(`${USERS_PATH}?error=${encodeURIComponent(error.message)}`);
      }
    }
  }

  // Sin contraseña se invita: Supabase envía el correo "Invite user" con un
  // código, y la persona activa su cuenta y crea su contraseña en /activar.
  // Si ya estaba invitada y no ha entrado, se le reenvía la invitación.
  const { error } = password
    ? await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: datos })
    : await admin.auth.admin.inviteUserByEmail(email, datos ? { data: datos } : undefined);

  if (error) {
    redirect(`${USERS_PATH}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(USERS_PATH);
  redirect(USERS_PATH);
}

export async function deleteUser(formData: FormData) {
  const { user } = await requireAdmin();

  const id = String(formData.get("id") ?? "");
  if (!id) {
    redirect(`${USERS_PATH}?error=${encodeURIComponent("Falta el id del usuario.")}`);
  }

  // Salvaguarda: no permitir auto-eliminarse.
  if (id === user.id) {
    redirect(
      `${USERS_PATH}?error=${encodeURIComponent("No puedes eliminar tu propio usuario.")}`,
    );
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(id);

  if (error) {
    redirect(`${USERS_PATH}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(USERS_PATH);
  redirect(USERS_PATH);
}

/**
 * Asigna o quita un rol a un usuario (fila en user_roles).
 * Usa el cliente de SERVIDOR normal: las políticas RLS de admin lo permiten.
 * Se invoca desde un checkbox en el cliente.
 */
export async function setUserRole(
  targetUserId: string,
  roleId: string,
  enabled: boolean,
) {
  const { supabase, user } = await requireAdmin();

  // Salvaguarda: el admin actual no puede quitarse a sí mismo el rol 'admin'.
  if (!enabled && targetUserId === user.id) {
    const { data: role } = await supabase
      .from("roles")
      .select("name")
      .eq("id", roleId)
      .single<{ name: string }>();

    if (role?.name === "admin") {
      throw new Error("No puedes quitarte a ti mismo el rol 'admin'.");
    }
  }

  if (enabled) {
    await supabase
      .from("user_roles")
      .insert({ user_id: targetUserId, role_id: roleId });
  } else {
    await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", targetUserId)
      .eq("role_id", roleId);
  }

  revalidatePath(USERS_PATH);
}

/**
 * Asigna o quita un cliente a un usuario (fila en usuario_clientes).
 * Cliente de SERVIDOR normal: las políticas RLS de admin lo permiten.
 * Se invoca desde un checkbox en el cliente.
 */
export async function setUserCliente(
  targetUserId: string,
  clienteId: string,
  enabled: boolean,
) {
  const { supabase } = await requireAdmin();

  if (enabled) {
    await supabase
      .from("usuario_clientes")
      .insert({ user_id: targetUserId, cliente_id: clienteId });
  } else {
    await supabase
      .from("usuario_clientes")
      .delete()
      .eq("user_id", targetUserId)
      .eq("cliente_id", clienteId);
  }

  revalidatePath(USERS_PATH);
  revalidatePath("/");
}

/**
 * Marca o desmarca un tablero para un usuario (fila en usuario_tableros).
 * Si la persona tiene tableros marcados de un cliente, de ese cliente ve solo
 * los marcados; sin marcas, ve todos (ver scripts/tableros_por_usuario.sql).
 */
export async function setUserTablero(
  targetUserId: string,
  dashboardId: number,
  enabled: boolean,
) {
  const { supabase } = await requireAdmin();

  if (!Number.isInteger(dashboardId) || dashboardId <= 0) {
    throw new Error("Tablero inválido.");
  }

  const { error } = enabled
    ? await supabase
        .from("usuario_tableros")
        .upsert(
          { user_id: targetUserId, dashboard_id: dashboardId },
          { onConflict: "user_id,dashboard_id", ignoreDuplicates: true },
        )
    : await supabase
        .from("usuario_tableros")
        .delete()
        .eq("user_id", targetUserId)
        .eq("dashboard_id", dashboardId);

  if (error) throw new Error(error.message);

  revalidatePath(USERS_PATH);
  revalidatePath("/");
}

/**
 * Enciende o apaga la segregación de datos de un usuario. Los límites ya
 * guardados no se borran: si vuelve a encenderse, quedan como estaban.
 */
export async function setSegregacionUsuario(
  targetUserId: string,
  requiere: boolean,
) {
  const { supabase } = await requireAdmin();

  const { error } = await supabase
    .from("usuario_segregacion")
    .upsert(
      { user_id: targetUserId, requiere, actualizado_en: new Date().toISOString() },
      { onConflict: "user_id" },
    );

  if (error) throw new Error(error.message);

  revalidatePath(USERS_PATH);
}

/**
 * Guarda los valores que un usuario puede ver de una variable dentro de un
 * tablero. Sin valores, se borra el renglón: esa variable deja de limitar.
 */
export async function guardarLimite(
  targetUserId: string,
  dashboardSlug: string,
  variable: string,
  valores: string[],
) {
  const { supabase } = await requireAdmin();

  const limpios = [...new Set(valores.filter(Boolean))];

  if (limpios.length === 0) {
    const { error } = await supabase
      .from("usuario_limites")
      .delete()
      .eq("user_id", targetUserId)
      .eq("dashboard_slug", dashboardSlug)
      .eq("variable", variable);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("usuario_limites").upsert(
      {
        user_id: targetUserId,
        dashboard_slug: dashboardSlug,
        variable,
        valores: limpios,
        actualizado_en: new Date().toISOString(),
      },
      { onConflict: "user_id,dashboard_slug,variable" },
    );
    if (error) throw new Error(error.message);
  }

  revalidatePath(USERS_PATH);
}

/** Deja un tablero sin ninguna limitación para ese usuario. */
export async function limpiarLimites(targetUserId: string, dashboardSlug: string) {
  const { supabase } = await requireAdmin();

  const { error } = await supabase
    .from("usuario_limites")
    .delete()
    .eq("user_id", targetUserId)
    .eq("dashboard_slug", dashboardSlug);

  if (error) throw new Error(error.message);

  revalidatePath(USERS_PATH);
}
