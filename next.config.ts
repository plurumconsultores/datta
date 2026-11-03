import type { NextConfig } from "next";
  const nextConfig: NextConfig = {
    // ...lo que ya tengas...
    experimental: {
      serverActions: {
        /*
         * Tope del cuerpo de una server action. Solo se acerca al límite
         * cuando se pega el HTML de un tablero nuevo: editar los datos de uno
         * que ya existe no reenvía el HTML. Vercel no deja pasar de 4,5 MB en
         * una función, así que subir más de aquí no serviría de nada.
         */
        bodySizeLimit: '4mb',
      },
    },
  };
/*const nextConfig: NextConfig = {
  /* config options here 
};*/

export default nextConfig;
