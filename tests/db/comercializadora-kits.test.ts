import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

describe('Componentes de kits (migración 142)', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await crearDbLocal();
    await db.exec(`insert into com_catalogo (sku, nombre) values ('K', 'Vaso + manga'), ('V', 'Vaso'), ('M', 'Manga');
      insert into com_kit_componentes (kit_sku, sku, cantidad) values ('K', 'V', 1);`);
  });
  const alta = (kit: string, sku: string, n: number) =>
    db.query(`insert into com_kit_componentes (kit_sku, sku, cantidad) values ($1, $2, $3)`, [kit, sku, n]);

  it('rechaza repetidos, cantidades no positivas, el kit dentro de sí mismo y SKU fuera del catálogo', async () => {
    await expect(alta('K', 'V', 2)).rejects.toThrow(/duplicate key/);
    await expect(alta('K', 'M', 0)).rejects.toThrow(/check constraint/);
    await expect(alta('K', 'K', 1)).rejects.toThrow(/check constraint/);
    await expect(alta('K', 'NO-EXISTE', 1)).rejects.toThrow(/foreign key/);
  });

  it('quien tiene el módulo la lee, pero nadie la edita desde el portal', async () => {
    const id = await crearUsuario(db, 'interno');
    await darModulo(db, id, 'comercializadora', 'edicion');
    await comoUsuario(db, id, async () => {
      expect((await db.query('select * from com_kit_componentes')).rows).toHaveLength(1);
      await expect(db.query('delete from com_kit_componentes')).rejects.toThrow(/permission denied/);
    });
  });
});
