// Pedido del usuario 2026-12-28: los kits y grupos de productos no salen en Qué pedir ni en el correo.
import { describe, expect, it } from 'vitest';
import { esKit } from '@/lib/comercializadora/quepedir';

describe('esKit: por nombre, como los reconoce el usuario en Zoho', () => {
  it.each(['Kit de Apertura', 'KIT DE APERTURA GDL', 'Barra (kit)', 'Kits Editions', 'Vaso 12 oz + Tapa 80 mm', 'Vaso 12oz +Tapa', 'Vaso+Tapa', 'Vaso + Tapa + Manga'])(
    '%s es kit', (n) => expect(esKit(n)).toBe(true));
  it.each(['Tablet Cliente Samsung Galaxy A11 Plus', 'Tablet Galaxy A9+', 'Tablet Galaxy A9+ 128GB', 'Kitchen Aid', 'Cafe en Grano Kraft 250g', 'Sudadera The Coffee XL', '', null, undefined])(
    '%s no es kit', (n) => expect(esKit(n)).toBe(false));
});
