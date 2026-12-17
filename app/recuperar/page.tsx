import { cambiarClave, pedirCodigo } from "./actions";
import { correoRecordado, mensajeDeError } from "@/lib/acceso";
import {
  Aviso,
  BotonPrimario,
  CampoCodigo,
  CampoCorreo,
  CamposClave,
  EnlaceAcceso,
  TarjetaAcceso,
} from "@/app/components/PantallaAcceso";

/**
 * Recuperación de contraseña en dos pasos, con un código por correo (no con un
 * enlace, por los filtros del correo corporativo). Es pública (ver proxy.ts).
 *
 *   /recuperar              -> pide el correo y envía el código
 *   /recuperar?paso=codigo  -> pide el código y la contraseña nueva
 */
export default async function RecuperarPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; paso?: string }>;
}) {
  const { error, paso } = await searchParams;
  const mensaje = mensajeDeError(error);
  const correo = await correoRecordado();

  if (paso === "codigo") {
    return (
      <TarjetaAcceso
        titulo="Crea tu contraseña"
        subtitulo="Escribe el código que te llegó al correo y elige una contraseña nueva."
      >
        {mensaje ? (
          <Aviso tipo="error">{mensaje}</Aviso>
        ) : (
          <Aviso tipo="ok">
            Si el correo tiene una cuenta en Datta, te llegó un código. Revisa también el correo
            no deseado.
          </Aviso>
        )}

        <form action={cambiarClave} className="mt-6 flex flex-col gap-4">
          <CampoCorreo valor={correo} />
          <CampoCodigo etiqueta="Código" />
          <CamposClave />
          <BotonPrimario>Guardar y entrar</BotonPrimario>
        </form>

        <p className="mt-4 text-center text-xs text-muted">
          ¿No te llegó? <EnlaceAcceso href="/recuperar">Pide otro código</EnlaceAcceso>
        </p>
      </TarjetaAcceso>
    );
  }

  return (
    <TarjetaAcceso
      titulo="Recupera tu contraseña"
      subtitulo="Te enviaremos un código a tu correo para que crees una contraseña nueva."
    >
      {mensaje && <Aviso tipo="error">{mensaje}</Aviso>}

      <form action={pedirCodigo} className="mt-6 flex flex-col gap-4">
        <CampoCorreo valor={correo} />
        <BotonPrimario>Enviar código</BotonPrimario>
      </form>
    </TarjetaAcceso>
  );
}
