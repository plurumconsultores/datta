import { activar, fijarClave } from "./actions";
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
 * Primera entrada de una persona invitada: escribe el código que le llegó en
 * la invitación y crea su contraseña. Es pública (ver proxy.ts).
 *
 *   /activar             -> correo, código y contraseña nueva
 *   /activar?paso=clave  -> solo la contraseña, si el código ya se validó pero
 *                           la contraseña no se pudo guardar
 */
export default async function ActivarPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; paso?: string }>;
}) {
  const { error, paso } = await searchParams;
  const mensaje = mensajeDeError(error);

  if (paso === "clave") {
    return (
      <TarjetaAcceso
        titulo="Crea tu contraseña"
        subtitulo="Tu código ya quedó validado. Solo falta la contraseña."
      >
        {mensaje && (
          <Aviso tipo="error">
            {mensaje}
            {error === "sesion" && (
              <>
                {" "}
                <EnlaceAcceso href="/recuperar">Pedir un código</EnlaceAcceso>
              </>
            )}
          </Aviso>
        )}

        <form action={fijarClave} className="mt-6 flex flex-col gap-4">
          <CamposClave />
          <BotonPrimario>Guardar y entrar</BotonPrimario>
        </form>
      </TarjetaAcceso>
    );
  }

  return (
    <TarjetaAcceso
      titulo="Activa tu cuenta"
      subtitulo="Escribe el código que te llegó en el correo de invitación y crea tu contraseña."
    >
      {mensaje && <Aviso tipo="error">{mensaje}</Aviso>}

      <form action={activar} className="mt-6 flex flex-col gap-4">
        <CampoCorreo valor={await correoRecordado()} />
        <CampoCodigo etiqueta="Código de la invitación" />
        <CamposClave />
        <BotonPrimario>Activar y entrar</BotonPrimario>
      </form>

      <p className="mt-4 text-center text-xs text-muted">
        ¿Se te venció el código? <EnlaceAcceso href="/recuperar">Pide uno nuevo</EnlaceAcceso>
      </p>
    </TarjetaAcceso>
  );
}
