import type { NextConfig } from 'next';
import { BASE } from './lib/ruta';

/**
 * Dominio propio de producción, fijo a propósito: en Dodo, tomarlo de VERCEL_PROJECT_PRODUCTION_URL dejó el /api
 * viejo en 502 (DNS_HOSTNAME_NOT_FOUND).
 */
const PROPIO = 'https://portal.thecoffeemexico.com';

const config: NextConfig = {
  poweredByHeader: false,
  basePath: BASE,
  // El PDF lanza @sparticuz/chromium: sus binarios comprimidos (bin/*.br) no entran solos al paquete de la función.
  outputFileTracingIncludes: {
    '/comercializadora/reporte-semanal/descargar': ['./node_modules/@sparticuz/chromium/bin/**/*'],
    '/comercializadora/compras/descargar': ['./node_modules/@sparticuz/chromium/bin/**/*'],
    // «Descargar PDF» de Sucursales (Tablero México, de ciudad y cada sucursal).
    '/api/sucursales/reporte-pdf': ['./node_modules/@sparticuz/chromium/bin/**/*'],
  },
  experimental: {
    // Detrás de la puerta el Origin es helperholding.com y el Host el de Vercel: sin esto Next rechaza los Server Actions.
    serverActions: { allowedOrigins: ['helperholding.com', 'www.helperholding.com'] },
  },
  // Rutas viejas sin el prefijo. Las páginas (favoritos, enlaces de correos y del aviso de la hoja vieja, consentimiento
  // OAuth, confirmación de Auth) se redirigen. /api, /mcp y /.well-known no: los crons, n8n, Rappi, Claude y Grok (MCP
  // con OAuth) las llaman con POST o sin seguir redirecciones, y el MCP se anuncia en esas URL; se reescriben.
  async redirects() {
    return [
      { source: '/', destination: BASE, basePath: false, permanent: false },
      {
        source: '/:ruta((?!thecoffee(?:/|$)|api(?:/|$)|mcp(?:/|$)|\\.well-known(?:/|$)).+)',
        destination: `${BASE}/:ruta`,
        basePath: false,
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/api/:ruta*', destination: `${PROPIO}${BASE}/api/:ruta*`, basePath: false },
        { source: '/mcp', destination: `${PROPIO}${BASE}/mcp`, basePath: false },
        {
          source: '/.well-known/:ruta*',
          destination: `${PROPIO}${BASE}/.well-known/:ruta*`,
          basePath: false,
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};
export default config;
