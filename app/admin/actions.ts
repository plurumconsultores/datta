"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { leerVariablesDeclaradas } from "@/lib/segregacion";

type DashboardType = "native" | "powerbi";

/**
 * Lee y valida los campos del formulario de tablero.
 * Devuelve el registro listo para insert/update, o un mensaje de error.
 *
 * Con `conservarHtml`, el HTML no viaja en el formulario y el registro sale sin
 * las columnas `content` y `variables`: así se puede cambiar el cliente, el
 * título o el orden de un tablero pesado sin reenviar megas de HTML, que es lo
 * que hacía fallar el guardado de los tableros grandes.
 */
function parseDashboardForm(
  formData: FormData,
  conservarHtml = false,
):
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; error: string } {
  const slug = String(formData.get("slug") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const type = String(formData.get("type") ?? "") as DashboardType;
  const content = String(formData.get("content") ?? "");
  const embedUrl = String(formData.get("embed_url") ?? "").trim();
  const sortOrderRaw = String(formData.get("sort_order") ?? "").trim();
  const isActive = formData.get("is_active") != null;
  const clienteIdRaw = String(formData.get("cliente_id") ?? "").trim();

  if (!slug || !title) {
    return { ok: false, error: "El slug y el título son obligatorios." };
  }
  if (type !== "native" && type !== "powerbi") {
    return { ok: false, error: "Tipo de tablero no válido." };
  }
  if (type === "native" && !content.trim() && !conservarHtml) {
    return { ok: false, error: "Un tablero nativo requiere contenido (HTML)." };
  }
  if (type === "powerbi" && !embedUrl) {
    return { ok: false, error: "Un tablero Power BI requiere una URL de embed." };
  }

  const sortOrder = sortOrderRaw === "" ? 0 : Number(sortOrderRaw);
  if (Number.isNaN(sortOrder)) {
    return { ok: false, error: "El orden debe ser un número." };
  }

  const row: Record<string, unknown> = {
    slug,
    title,
    description: description || null,
    type,
    embed_url: type === "powerbi" ? embedUrl : null,
    sort_order: sortOrder,
    is_active: isActive,
    // "Interno" (vacío) se guarda como null; si no, el id del cliente.
    cliente_id: clienteIdRaw === "" ? null : clienteIdRaw,
  };

  if (!conservarHtml) {
    // Solo guardamos el campo correspondiente al tipo; el otro se limpia.
    row.content = type === "native" ? content : null;
    // Variables por las que se puede segregar: se releen del HTML cada vez que
    // se guarda, para que Administración no quede desactualizada.
    row.variables = type === "native" ? leerVariablesDeclaradas(content) : [];
  }

  return { ok: true, row };
}

export async function createDashboard(formData: FormData) {
  const { supabase } = await requireAdmin();

  const parsed = parseDashboardForm(formData);
  if (!parsed.ok) {
    redirect(`/admin?error=${encodeURIComponent(parsed.error)}`);
  }

  const { error } = await supabase.from("dashboards").insert(parsed.row);
  if (error) {
    redirect(`/admin?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin");
}

export async function updateDashboard(formData: FormData) {
  const { supabase } = await requireAdmin();

  const id = String(formData.get("id") ?? "");
  if (!id) {
    redirect(`/admin?error=${encodeURIComponent("Falta el id del tablero.")}`);
  }

  /*
   * Campo de HTML vacío = "deja el que ya está". Al editar, el formulario no
   * trae el HTML guardado, así que cambiar el cliente de un tablero de varios
   * megas manda unos pocos bytes. Antes se reenviaba entero y el guardado se
   * caía al pasarse del tamaño máximo de una server action.
   */
  const conservarHtml = String(formData.get("content") ?? "").trim() === "";

  const parsed = parseDashboardForm(formData, conservarHtml);
  if (!parsed.ok) {
    redirect(`/admin?error=${encodeURIComponent(parsed.error)}`);
  }

  if (conservarHtml && parsed.row.type === "native") {
    // Se comprueba sin traer el HTML: solo cuenta si la fila lo tiene.
    const { count } = await supabase
      .from("dashboards")
      .select("id", { count: "exact", head: true })
      .eq("id", id)
      .not("content", "is", null);

    if (!count) {
      redirect(
        `/admin?error=${encodeURIComponent(
          "Este tablero todavía no tiene HTML guardado: pega el contenido antes de guardar.",
        )}`,
      );
    }
  }

  const { error } = await supabase
    .from("dashboards")
    .update(parsed.row)
    .eq("id", id);
  if (error) {
    redirect(`/admin?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin");
}

export async function deleteDashboard(formData: FormData) {
  const { supabase } = await requireAdmin();

  const id = String(formData.get("id") ?? "");
  if (!id) {
    redirect(`/admin?error=${encodeURIComponent("Falta el id del tablero.")}`);
  }

  const { error } = await supabase.from("dashboards").delete().eq("id", id);
  if (error) {
    redirect(`/admin?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin");
}
