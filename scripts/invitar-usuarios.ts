/**
 * Invita usuarios a Datta por tandas. Supabase crea cada cuenta y envía el
 * correo "Invite user" con un código; la persona activa su cuenta en /activar.
 * Opcionalmente asigna a todos a un cliente, para que en Datta vean solo los
 * tableros de ese cliente (por ejemplo, el juego Vamos Ariba).
 *
 * Uso, desde C:\Proyectos\datta:
 *   npm run invitar-usuarios -- <archivo.csv> [opciones]
 *
 * Opciones:
 *   --cliente "<nombre o id>"   asigna a cada persona a ese cliente de Datta
 *   --tablero <slug>            de ese cliente, la persona ve solo este tablero
 *                               (se puede repetir o separar con comas). Sin esto
 *                               ve todos los tableros del cliente. Ej.: para los
 *                               jugadores, --tablero vamos-ariba
 *   --programa "<nombre>"       nombre que muestra el correo de invitación
 *   --marca geb                 el correo sale con la identidad de Grupo Energía
 *                               Bogotá (colores y logos de GEB); sin esto sale
 *                               con la de Plurum. Queda en la cuenta, así que
 *                               también aplica a los códigos que pida después
 *   --reenviar                  vuelve a invitar a quien fue invitado y no ha entrado
 *   --pausa <segundos>          espera entre correos (por defecto 3)
 *   --enviar                    sin esto es un ensayo: muestra lo que haría
 *                               y no crea ni envía nada
 *
 * El CSV necesita una columna "correo" (o "email"); las demás se ignoran, para
 * no guardar en Datta más datos personales de los necesarios. Acepta coma o
 * punto y coma como separador (Excel en español usa ";").
 */
import { loadEnvFile } from "node:process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

type Opciones = {
  archivo?: string;
  cliente?: string;
  tableros: string[];
  programa?: string;
  marca?: string;
  reenviar: boolean;
  pausa: number;
  enviar: boolean;
};

function leerOpciones(argv: string[]): Opciones {
  const opciones: Opciones = { tableros: [], reenviar: false, pausa: 3, enviar: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--enviar") opciones.enviar = true;
    else if (a === "--reenviar") opciones.reenviar = true;
    else if (a === "--cliente") opciones.cliente = argv[++i];
    else if (a === "--tablero")
      opciones.tableros.push(
        ...String(argv[++i] ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    else if (a === "--programa") opciones.programa = argv[++i];
    else if (a === "--marca") opciones.marca = String(argv[++i] ?? "").trim().toLowerCase();
    else if (a === "--pausa") opciones.pausa = Math.max(0, Number(argv[++i]) || 0);
    else if (!a.startsWith("--")) opciones.archivo = a;
  }
  return opciones;
}

/** Saca los correos del CSV: columna "correo" o "email", sin repetidos. */
function leerCorreos(ruta: string): string[] {
  const texto = readFileSync(ruta, "utf8").replace(/^\uFEFF/, "");
  const lineas = texto.split(/\r?\n/).filter((linea) => linea.trim() !== "");
  if (lineas.length === 0) return [];

  const separador = lineas[0].split(";").length > lineas[0].split(",").length ? ";" : ",";
  const celdas = (linea: string) =>
    linea.split(separador).map((celda) => celda.trim().replace(/^"(.*)"$/, "$1").trim());

  const encabezado = celdas(lineas[0]).map((c) => c.toLowerCase());
  const columna = encabezado.findIndex((c) => c === "correo" || c === "email");
  if (columna === -1) return [];

  const correos = lineas
    .slice(1)
    .map((linea) => (celdas(linea)[columna] ?? "").toLowerCase())
    .filter((correo) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo));
  return [...new Set(correos)];
}

const esperar = (segundos: number) => new Promise((r) => setTimeout(r, segundos * 1000));

async function main() {
  try {
    loadEnvFile(".env.local");
  } catch {
    // Sin .env.local se usan las variables del entorno, si están.
  }

  const { archivo, cliente, tableros, programa, marca, reenviar, pausa, enviar } = leerOpciones(process.argv.slice(2));
  if (!archivo) {
    console.error("Uso: npm run invitar-usuarios -- <archivo.csv> [--cliente \"...\"] [--tablero slug] [--programa \"...\"] [--marca geb] [--reenviar] [--pausa 3] [--enviar]");
    process.exit(1);
  }
  if (tableros.length && !cliente) {
    console.error("--tablero necesita --cliente: los tableros se eligen dentro de un cliente.");
    process.exit(1);
  }
  if (marca && marca !== "geb") {
    console.error('--marca solo acepta "geb". Sin --marca, el correo sale con la marca de Plurum.');
    process.exit(1);
  }
  // Datos que quedan en la cuenta: los usan el correo de invitación y los
  // códigos que la persona pida después (programa y marca del correo).
  const datos: Record<string, string> = {};
  if (programa) datos.programa = programa;
  if (marca) datos.marca = marca;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    console.error("Faltan NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SECRET_KEY en .env.local");
    process.exit(1);
  }

  // Llave secreta: SOLO en scripts locales. Nunca en el navegador ni en el repo.
  const supabase = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const correos = leerCorreos(archivo);
  if (correos.length === 0) {
    console.error('El CSV no trae correos válidos. Revisa que tenga una columna "correo" o "email".');
    process.exit(1);
  }

  // Cliente al que se asignan, por nombre o por id.
  let clienteId: string | null = null;
  if (cliente) {
    const { data, error } = await supabase.from("clientes").select("id, nombre");
    if (error) {
      console.error("No se pudo leer la lista de clientes:", error.message);
      process.exit(1);
    }
    const encontrado = (data ?? []).find(
      (c) => String(c.id) === cliente || String(c.nombre).toLowerCase() === cliente.toLowerCase(),
    );
    if (!encontrado) {
      console.error(`No existe el cliente "${cliente}". Créalo primero en Administración > Clientes.`);
      process.exit(1);
    }
    clienteId = String(encontrado.id);
  }

  // Tableros que verá cada persona dentro de ese cliente (los demás no).
  const tablerosIds: number[] = [];
  if (tableros.length && clienteId) {
    const { data, error } = await supabase
      .from("dashboards")
      .select("id, slug, cliente_id")
      .in("slug", tableros);
    if (error) {
      console.error("No se pudo leer la lista de tableros:", error.message);
      process.exit(1);
    }
    for (const slug of tableros) {
      const t = (data ?? []).find((d) => d.slug === slug);
      if (!t) {
        console.error(`No existe el tablero "${slug}".`);
        process.exit(1);
      }
      if (String(t.cliente_id) !== clienteId) {
        console.error(`El tablero "${slug}" no es del cliente "${cliente}". Asígnalo primero en Administración.`);
        process.exit(1);
      }
      tablerosIds.push(Number(t.id));
    }
    const { error: errorTabla } = await supabase.from("usuario_tableros").select("user_id").limit(1);
    if (errorTabla) {
      console.error("Falta correr scripts/tableros_por_usuario.sql en Supabase:", errorTabla.message);
      process.exit(1);
    }
  }

  // Cuentas que ya existen: quién ya entró y quién sigue con la invitación pendiente.
  const existentes = new Map<string, { id: string; activa: boolean; meta: Record<string, unknown> }>();
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page: pagina, perPage: 1000 });
    if (error) {
      console.error("No se pudo leer la lista de usuarios:", error.message);
      process.exit(1);
    }
    for (const u of data.users) {
      if (u.email)
        existentes.set(u.email.toLowerCase(), {
          id: u.id,
          activa: Boolean(u.email_confirmed_at),
          meta: u.user_metadata ?? {},
        });
    }
    if (data.users.length < 1000) break;
  }

  const nuevas = correos.filter((c) => !existentes.has(c));
  const pendientes = correos.filter((c) => existentes.has(c) && !existentes.get(c)!.activa);
  const aInvitar = reenviar ? [...nuevas, ...pendientes] : nuevas;

  console.log(
    `${correos.length} correos en el CSV: ${nuevas.length} sin cuenta, ` +
      `${pendientes.length} invitados que no han entrado y ` +
      `${correos.length - nuevas.length - pendientes.length} con la cuenta ya activa.`,
  );
  console.log(
    `Se enviarán ${aInvitar.length} invitaciones` +
      (reenviar ? " (incluye reenvíos)." : ". Usa --reenviar para volver a invitar a los pendientes.") +
      (clienteId ? ` Todos quedan asignados al cliente "${cliente}".` : "") +
      (tablerosIds.length ? ` De ese cliente verán solo: ${tableros.join(", ")}.` : "") +
      (marca ? " El correo sale con la marca de GEB." : ""),
  );

  if (!enviar) {
    aInvitar.slice(0, 10).forEach((c) => console.log(`  invitaría a ${c}`));
    if (aInvitar.length > 10) console.log(`  ... y ${aInvitar.length - 10} más`);
    console.log("Ensayo: no se creó ni se envió nada. Agrega --enviar para hacerlo de verdad.");
    return;
  }

  let enviadas = 0;
  let fallidas = 0;
  for (const correo of correos) {
    let userId = existentes.get(correo)?.id ?? null;

    // Al reenviar la invitación, Supabase no cambia los datos de una cuenta que
    // ya existe: se le ponen antes, para que el correo salga con la marca.
    const existente = existentes.get(correo);
    if (existente && Object.keys(datos).length) {
      const { error } = await supabase.auth.admin.updateUserById(existente.id, {
        user_metadata: { ...existente.meta, ...datos },
      });
      if (error) console.error(`  ✗ no se pudo guardar la marca de ${correo}: ${error.message}`);
    }

    if (aInvitar.includes(correo)) {
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(correo, {
        data: Object.keys(datos).length ? datos : undefined,
      });
      if (error) {
        fallidas++;
        console.error(`  ✗ ${correo}: ${error.message}`);
        continue;
      }
      userId = data.user.id;
      enviadas++;
      console.log(`  ✓ invitación enviada a ${correo}`);
      await esperar(pausa);
    }

    if (clienteId && userId) {
      const { data: ya } = await supabase
        .from("usuario_clientes")
        .select("user_id")
        .eq("user_id", userId)
        .eq("cliente_id", clienteId)
        .maybeSingle();
      if (!ya) {
        const { error } = await supabase
          .from("usuario_clientes")
          .insert({ user_id: userId, cliente_id: clienteId });
        if (error) console.error(`  ✗ no se pudo asignar el cliente a ${correo}: ${error.message}`);
      }
      if (tablerosIds.length) {
        const { error } = await supabase
          .from("usuario_tableros")
          .upsert(
            tablerosIds.map((dashboard_id) => ({ user_id: userId, dashboard_id })),
            { onConflict: "user_id,dashboard_id", ignoreDuplicates: true },
          );
        if (error) console.error(`  ✗ no se pudieron marcar los tableros de ${correo}: ${error.message}`);
      }
    }
  }

  console.log(`Listo: ${enviadas} invitaciones enviadas, ${fallidas} con error.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
