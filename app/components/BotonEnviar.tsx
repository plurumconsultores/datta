"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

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
      className="login-color login-color-boton mt-2 flex w-full items-center justify-center gap-2.5 rounded-2xl px-4 py-3.5 text-[15px] font-semibold text-white shadow-[0_10px_22px_-12px_rgba(12,24,8,0.75)] transition hover:-translate-y-px hover:brightness-110 hover:saturate-[1.06] active:translate-y-0 disabled:cursor-wait disabled:opacity-70 disabled:hover:translate-y-0"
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
