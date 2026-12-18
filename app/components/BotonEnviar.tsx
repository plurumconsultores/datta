"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { botonPrimarioClass } from "./estilosAcceso";

/**
 * Botón de envío de /activar y /recuperar. Mientras el formulario se envía
 * queda deshabilitado y dice "Un momento…", para que nadie lo toque dos veces:
 * en el celular el primer toque gastaba el código y el segundo mostraba el
 * error de código vencido, aunque la cuenta sí quedaba activada.
 */
export function BotonEnviar({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={botonPrimarioClass}
    >
      {pending ? "Un momento…" : children}
      {!pending && (
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          className="h-[17px] w-[17px] stroke-current stroke-2 [fill:none]"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h13M13 6l6 6-6 6" />
        </svg>
      )}
    </button>
  );
}
