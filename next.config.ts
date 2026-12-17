import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todas las respuestas.
 *
 * No hay una CSP para scripts: los tableros nativos traen su propio HTML y sus
 * librerías (CDN, estilos en línea) y una política estricta los rompería.
 */
const cabecerasComunes = [
  // El navegador no adivina el tipo de un archivo: usa el que dice el servidor.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // A otros sitios solo se les dice el dominio de origen, nunca la ruta ni los
  // parámetros (la ruta /raw de un tablero lleva el correo del usuario).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Permisos del navegador que Datta no usa, apagados.
  { key: "Permissions-Policy", value: "geolocation=(), payment=(), usb=()" },
];

/**
 * Solo Datta puede mostrar sus páginas dentro de un marco (protege contra el
 * clickjacking). Los tableros se siguen viendo en el visor, que es el mismo
 * origen. Las encuestas públicas (/e/...) quedan por fuera, por si alguna está
 * incrustada en otro sitio.
 */
const cabecerasMarco = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      /*
       * Tope del cuerpo de una server action. Solo se acerca al límite
       * cuando se pega el HTML de un tablero nuevo: editar los datos de uno
       * que ya existe no reenvía el HTML. Vercel no deja pasar de 4,5 MB en
       * una función, así que subir más de aquí no serviría de nada.
       */
      bodySizeLimit: "4mb",
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: cabecerasComunes },
      { source: "/:path((?!e/).*)", headers: cabecerasMarco },
    ];
  },
};

export default nextConfig;
