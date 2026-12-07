import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('../../../', import.meta.url));
const mocks = fileURLToPath(new URL('./mocks.tsx', import.meta.url));
const accionesFranq = fileURLToPath(new URL('./franq-acciones.ts', import.meta.url));
const accionesSoporte = fileURLToPath(new URL('./soporte-acciones.ts', import.meta.url));
const accionesCom = fileURLToPath(new URL('./com-acciones.ts', import.meta.url));
export default defineConfig({
  publicDir: fileURLToPath(new URL('../../../public', import.meta.url)),
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: [
      { find: 'next/link', replacement: mocks },
      { find: 'next/navigation', replacement: mocks },
      { find: 'server-only', replacement: mocks },
      { find: '@/app/(portal)/productos/actions', replacement: mocks },
      { find: '@/app/(portal)/configuracion/actions', replacement: mocks },
      { find: '@/app/(auth)/login/actions', replacement: mocks },
      { find: '@/app/(crm)/crm/acciones-pipeline', replacement: mocks },
      { find: '@/app/(crm)/crm/acciones', replacement: mocks },
      { find: '@/app/(franquiciatarios)/franquiciatarios/acciones', replacement: accionesFranq },
      { find: '@/app/(comercializadora)/comercializadora/acciones', replacement: accionesCom },
      { find: '@/app/(soporte)/soporte/acciones', replacement: accionesSoporte },
      { find: '@/app/(soporte)/soporte/contador', replacement: accionesSoporte },
      { find: '@/lib/supabase/cliente', replacement: mocks },
      { find: '@', replacement: raiz },
    ],
  },
});
