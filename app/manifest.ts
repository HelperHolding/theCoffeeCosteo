import type { MetadataRoute } from 'next';
import { BASE } from '@/lib/ruta';

/**
 * Manifiesto de app web: con él Chrome (Android, tablets) y Edge ofrecen «Instalar app» y el portal abre sin la barra
 * del navegador. Sin él, «Agregar a pantalla principal» solo crea un acceso directo que abre una pestaña.
 * Las rutas llevan el prefijo a mano: el manifiesto es un archivo, no pasa por next/link.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Sin barra final: Next sirve el inicio como /thecoffee y el scope es prefijo de texto (cubre /thecoffee/...).
    id: BASE,
    name: 'Helper Holding · The Coffee',
    short_name: 'The Coffee',
    description: 'Plataforma de Helper Holding: sucursales, ventas, costeo, CRM y abastos de The Coffee',
    lang: 'es-MX',
    start_url: BASE,
    scope: BASE,
    display: 'standalone',
    orientation: 'any',
    background_color: '#f6f4ef',
    theme_color: '#f6f4ef',
    icons: [
      { src: `${BASE}/app/icono-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${BASE}/app/icono-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${BASE}/app/icono-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
