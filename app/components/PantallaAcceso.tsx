import Image from "next/image";
import Link from "next/link";
import type { InputHTMLAttributes, ReactNode } from "react";
import { CaritaPlurum, FondoPlurum } from "@/app/login/FondoPlurum";
import { LARGO_MINIMO_CLAVE } from "@/lib/acceso";
import { BotonEnviar } from "./BotonEnviar";
import { botonPrimarioClass } from "./estilosAcceso";

/**
 * Piezas de las pantallas de acceso que no son el login: activar una cuenta
 * invitada (/activar) y recuperar la contraseña (/recuperar). Copian el
 * aspecto de /login para que todo el ingreso se vea igual.
 */

const etiquetaClass = "flex flex-col gap-1.5 text-[13px] font-semibold text-ink";
const campoClass =
  "relative flex items-center rounded-2xl border border-ink/15 bg-surface transition focus-within:border-brand-400 focus-within:shadow-[0_0_0_4px_rgba(35,232,232,0.28)]";
const entradaClass =
  "w-full rounded-2xl border-0 bg-transparent py-3.5 pl-10 pr-4 text-[15px] text-ink outline-none placeholder:text-muted/60";
const iconoClass =
  "pointer-events-none absolute left-3.5 h-[17px] w-[17px] stroke-muted stroke-[1.7] [fill:none]";

function IconoCorreo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={iconoClass} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </svg>
  );
}

function IconoCodigo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={iconoClass} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M7 12h.01M10.5 12h.01M14 12h.01M17.5 12h.01" />
    </svg>
  );
}

function IconoClave() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={iconoClass} strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="10.5" width="16" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 018 0v3" />
    </svg>
  );
}

/** Campo con ícono, igual a los del login. */
function Campo({
  etiqueta,
  icono,
  ...input
}: { etiqueta: string; icono: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={etiquetaClass}>
      {etiqueta}
      <span className={campoClass}>
        {icono}
        <input {...input} className={entradaClass} />
      </span>
    </label>
  );
}

export function CampoCorreo({ valor }: { valor: string }) {
  return (
    <Campo
      etiqueta="Correo"
      icono={<IconoCorreo />}
      type="email"
      name="email"
      required
      autoComplete="email"
      defaultValue={valor}
      placeholder="nombre@empresa.com"
    />
  );
}

export function CampoCodigo({ etiqueta }: { etiqueta: string }) {
  return (
    <Campo
      etiqueta={etiqueta}
      icono={<IconoCodigo />}
      type="text"
      name="codigo"
      required
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="123456"
    />
  );
}

/** Contraseña nueva y su confirmación. */
export function CamposClave() {
  return (
    <>
      <Campo
        etiqueta="Contraseña nueva"
        icono={<IconoClave />}
        type="password"
        name="password"
        required
        minLength={LARGO_MINIMO_CLAVE}
        autoComplete="new-password"
        placeholder={`Mínimo ${LARGO_MINIMO_CLAVE} caracteres`}
      />
      <Campo
        etiqueta="Confirma la contraseña"
        icono={<IconoClave />}
        type="password"
        name="confirmar"
        required
        minLength={LARGO_MINIMO_CLAVE}
        autoComplete="new-password"
        placeholder="Escríbela otra vez"
      />
    </>
  );
}

export function Aviso({ tipo, children }: { tipo: "error" | "ok"; children: ReactNode }) {
  const colores =
    tipo === "error"
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return (
    <div
      role={tipo === "error" ? "alert" : "status"}
      className={`mt-5 flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] ${colores}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="mt-px h-4 w-4 shrink-0 stroke-current stroke-[1.8] [fill:none]"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        {tipo === "error" ? <path d="M12 8v4.5M12 16h.01" /> : <path d="M8.5 12.5l2.5 2.5 4.5-5" />}
      </svg>
      <span>{children}</span>
    </div>
  );
}

/** Botón de envío: se deshabilita mientras el formulario se envía (ver BotonEnviar). */
export function BotonPrimario({ children }: { children: ReactNode }) {
  return <BotonEnviar>{children}</BotonEnviar>;
}

export function EnlaceAcceso({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-semibold text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

/** Enlace con la forma del botón principal (por ejemplo, "Entrar a Datta"). */
export function EnlaceBoton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={botonPrimarioClass}>
      {children}
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="h-[17px] w-[17px] stroke-current stroke-2 [fill:none]"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 12h13M13 6l6 6-6 6" />
      </svg>
    </Link>
  );
}

/** El marco de la pantalla: fondo, logotipo y tarjeta, como en /login. */
export function TarjetaAcceso({
  titulo,
  subtitulo,
  sinVolver = false,
  children,
}: {
  titulo: string;
  subtitulo: string;
  /** Oculta "Volver al inicio de sesión" (por ejemplo, con la sesión ya abierta). */
  sinVolver?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="login-escena relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-5 py-12">
      <FondoPlurum />

      <div className="relative mb-14 flex justify-center">
        <Image
          src="/plurum-blanco.svg"
          alt="Plurum"
          width={233}
          height={95}
          priority
          unoptimized
          className="h-[34px] w-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.28)]"
        />
      </div>

      <div className="login-tarjeta relative w-full max-w-[420px] rounded-[28px] bg-surface/[0.97] px-6 pb-8 pt-[66px] shadow-[0_30px_70px_-24px_rgba(12,24,8,0.55),0_2px_8px_rgba(12,24,8,0.12)] backdrop-blur-sm sm:px-8">
        <div className="login-color absolute -top-11 left-1/2 flex h-[88px] w-[88px] -translate-x-1/2 items-center justify-center rounded-[28px] shadow-[0_14px_30px_-8px_rgba(12,24,8,0.62),inset_0_1px_0_rgba(255,255,255,0.3)]">
          <CaritaPlurum className="h-11 w-auto fill-white" />
        </div>

        <h1 className="text-center text-[27px] font-bold tracking-tight text-ink">{titulo}</h1>
        <p className="mt-1.5 text-center text-sm leading-relaxed text-muted">{subtitulo}</p>

        {children}

        {!sinVolver && (
          <p className="mt-5 text-center text-xs leading-relaxed text-muted">
            <EnlaceAcceso href="/login">Volver al inicio de sesión</EnlaceAcceso>
          </p>
        )}
      </div>

      <p className="relative mt-7 flex items-center gap-2 text-xs text-white/60">
        <span aria-hidden className="h-1 w-1 rounded-full bg-accent" />
        Plurum · {new Date().getFullYear()}
      </p>
    </main>
  );
}
