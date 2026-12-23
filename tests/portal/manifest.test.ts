import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { BASE } from '@/lib/ruta';

describe('manifiesto de app web (instalable en tablets)', () => {
  const m = manifest();
  it('abre sin la barra del navegador y no se sale del portal', () => {
    expect(m.display).toBe('standalone');
    // El inicio real es /thecoffee (Next quita la barra final): debe quedar dentro del scope, igual que las subrutas.
    for (const ruta of [BASE, `${BASE}/`, `${BASE}/sucursales`, m.start_url!])
      expect(ruta.startsWith(m.scope!), ruta).toBe(true);
    expect('/thecoffeex'.startsWith(`${m.scope}/`)).toBe(false);
    expect(m.name && m.short_name).toBeTruthy();
  });
  it('íconos de 192 y 512 (y maskable) con el prefijo, y que existan en public', () => {
    const tamanos = m.icons!.map((i) => `${i.sizes}:${i.purpose}`);
    expect(tamanos).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
    for (const i of m.icons!) {
      expect(i.src.startsWith(`${BASE}/`), i.src).toBe(true);
      expect(existsSync(`public${i.src.slice(BASE.length)}`), i.src).toBe(true);
    }
  });
});
