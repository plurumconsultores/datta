/**
 * Carga un tablero nativo desde un archivo HTML autocontenido, sin copiar/pegar.
 *
 * Uso:
 *   npm run cargar-tablero -- mi-slug "Mi título" ./ruta/al/tablero.html
 *   # o directamente:
 *   npx tsx scripts/cargar-tablero.ts mi-slug "Mi título" ./ruta/al/tablero.html
 *
 * - Si ya existe un dashboard con ese slug: actualiza solo title y content
 *   (no toca is_active, sort_order ni el cliente).
 * - Si no existe: inserta uno nuevo (type='native', is_active=true, sort_order=0).
 *   Con --cliente "<nombre o id>" el tablero nuevo queda de ese cliente; sin
 *   eso queda interno (solo lo ve el equipo de Plurum).
 */
import { loadEnvFile } from "node:process";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { leerVariablesDeclaradas } from "../lib/segregacion";

async function main() {
  // Carga .env.local (no se hace automáticamente fuera de Next.js).
  try {
    loadEnvFile(".env.local");
  } catch {
    // .env.local no existe: se usarán las variables del entorno si están presentes.
  }

  const args = process.argv.slice(2);
  const iCliente = args.indexOf("--cliente");
  const cliente = iCliente >= 0 ? args[iCliente + 1] : undefined;
  const posicionales =
    iCliente < 0 ? args : args.filter((_, i) => i !== iCliente && i !== iCliente + 1);
  const [slug, title, filePath] = posicionales;

  if (!slug || !title || !filePath || (iCliente >= 0 && !cliente)) {
    console.error(
      'Uso: npx tsx scripts/cargar-tablero.ts <slug> <title> <archivo.html> [--cliente "<nombre o id>"]',
    );
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    console.error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SECRET_KEY en .env.local",
    );
    process.exit(1);
  }

  const content = await readFile(filePath, "utf-8");

  // Variables por las que se puede segregar este tablero. Van declaradas en su
  // propio HTML (bloque <script id="datta-variables">); si no trae ninguna, el
  // tablero queda sin límites posibles.
  const variables = leerVariablesDeclaradas(content);
  console.log(
    variables.length === 0
      ? "Sin variables declaradas (no se podrá limitar por datos)."
      : `Variables declaradas: ${variables.map((v) => v.clave).join(", ")}`,
  );

  // Cliente con la llave secreta: SOLO servidor / scripts. Nunca en el navegador.
  const supabase = createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // ¿Ya existe un tablero con ese slug?
  const { data: existing, error: lookupError } = await supabase
    .from("dashboards")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (lookupError) {
    console.error("Error al consultar el tablero:", lookupError.message);
    process.exit(1);
  }

  if (existing) {
    // Actualiza solo title y content; conserva is_active y sort_order.
    let { data, error } = await supabase
      .from("dashboards")
      .update({ title, content, variables })
      .eq("slug", slug)
      .select("id, slug")
      .single();

    // Si todavía no se corrió scripts/segregacion_usuarios.sql, la columna
    // variables no existe: se sube el tablero igual, sin ellas.
    if (error) {
      console.warn(
        `No se pudo guardar 'variables' (${error.message}). Se sube el tablero sin ellas.`,
      );
      ({ data, error } = await supabase
        .from("dashboards")
        .update({ title, content })
        .eq("slug", slug)
        .select("id, slug")
        .single());
    }

    if (error || !data) {
      console.error("Error al actualizar el tablero:", error?.message ?? "sin datos");
      process.exit(1);
    }

    console.log(`Tablero actualizado: ${data.slug} (id: ${data.id})`);
  } else {
    // Cliente del tablero nuevo, por nombre o por id.
    let clienteId: number | null = null;
    if (cliente) {
      const { data: clientes, error: errorClientes } = await supabase
        .from("clientes")
        .select("id, nombre");
      if (errorClientes) {
        console.error("No se pudo leer la lista de clientes:", errorClientes.message);
        process.exit(1);
      }
      const encontrado = (clientes ?? []).find(
        (c) => String(c.id) === cliente || String(c.nombre).toLowerCase() === cliente.toLowerCase(),
      );
      if (!encontrado) {
        console.error(`No existe el cliente "${cliente}". Créalo primero en Administración > Clientes.`);
        process.exit(1);
      }
      clienteId = Number(encontrado.id);
    }

    const { data, error } = await supabase
      .from("dashboards")
      .insert({
        slug,
        title,
        type: "native",
        is_active: true,
        sort_order: 0,
        content,
        variables,
        cliente_id: clienteId,
      })
      .select("id, slug")
      .single();

    if (error) {
      console.error("Error al crear el tablero:", error.message);
      process.exit(1);
    }

    console.log(
      `Tablero creado: ${data.slug} (id: ${data.id})` +
        (cliente ? `, del cliente "${cliente}".` : ", interno (solo el equipo de Plurum)."),
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
