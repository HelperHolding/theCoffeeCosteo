'use client';
import { useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Download } from 'lucide-react';
import type { FilaLista, ResumenSucursal } from '@/lib/costeo/listas-sucursal';
import { dinero, porcentaje } from '@/lib/portal/consultas';
import { Button } from '@/components/ui/button';
import { Insignia, Vacio } from '@/components/portal/piezas';

const fecha = (f: string | null) =>
  f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '—';
const factor = (x: number | null) =>
  x === null ? '—' : x === 1 ? 'Estándar' : `${x > 1 ? '+' : '−'}${Math.round(Math.abs(x - 1) * 100)} %`;
const diferencia = (real: number | null, ref: number | null) =>
  real === null || ref === null || real === ref ? null : real - ref;

function Dif({ real, contra }: { real: number | null; contra: number | null }) {
  const d = diferencia(real, contra);
  if (d === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={d > 0 ? 'font-semibold text-crema-strong' : 'font-semibold text-bad'}>
      {d > 0 ? '+' : '−'}
      {dinero(Math.abs(d))}
    </span>
  );
}

function exportar(sucursales: ResumenSucursal[], elegida: ResumenSucursal | null, filas: FilaLista[]) {
  void import('xlsx').then((XLSX) => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.json_to_sheet(
        sucursales.map((s) => ({
          Sucursal: s.nombre,
          Ciudad: s.ciudad,
          Lista: s.lista,
          'Productos con precio real': s.conPrecio,
          'Distintos al estándar': s.distintas,
          'Lista vs estándar': factor(s.factor),
          'Distintos a su lista': s.distintasPortal,
        })),
      ),
      'Sucursales',
    );
    if (elegida)
      XLSX.utils.book_append_sheet(
        libro,
        XLSX.utils.json_to_sheet(
          filas.map((f) => ({
            Producto: f.producto,
            Categoría: f.categoria,
            Tamaño: f.tamano,
            'Código POS': f.codigo,
            Costo: f.costo,
            'Mostrador/App: su lista': f.canales.pos.portal,
            'Mostrador/App: margen bruto teórico': f.canales.pos.margenLista,
            'Mostrador/App: real': f.canales.pos.real,
            'Mostrador/App: estándar': f.canales.pos.estandar,
            'Mostrador/App: margen bruto real': f.canales.pos.margenReal,
            'Mostrador/App: último día': f.canales.pos.fecha,
            'Rappi: su lista': f.canales.rappi.portal,
            'Rappi: real': f.canales.rappi.real,
            'Rappi: estándar': f.canales.rappi.estandar,
            'Rappi: margen bruto real': f.canales.rappi.margenReal,
            'Rappi: último día': f.canales.rappi.fecha,
          })),
        ),
        elegida.nombre.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '),
      );
    XLSX.writeFile(
      libro,
      `listas-sucursal${elegida ? `-${elegida.companyId}` : ''}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  });
}

export function ListasSucursal({
  sucursales,
  elegida,
  filas,
  periodo,
}: {
  sucursales: ResumenSucursal[];
  elegida: number | null;
  filas: FilaLista[];
  periodo: { desde: string; hasta: string };
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [soloDistintas, setSoloDistintas] = useState(false);
  const actual = sucursales.find((s) => s.companyId === elegida) ?? null;
  const ordenadas = useMemo(
    () =>
      [...sucursales].sort(
        (a, b) =>
          Math.abs((b.factor ?? 1) - 1) - Math.abs((a.factor ?? 1) - 1) ||
          b.distintas - a.distintas ||
          a.nombre.localeCompare(b.nombre, 'es'),
      ),
    [sucursales],
  );
  const conDatos = sucursales.filter((s) => s.conPrecio > 0);
  const especiales = conDatos.filter((s) => s.factor !== null && s.factor !== 1);
  const visibles = soloDistintas
    ? filas.filter(
        (f) =>
          diferencia(f.canales.pos.real, f.canales.pos.estandar) !== null ||
          diferencia(f.canales.pos.real, f.canales.pos.portal) !== null ||
          diferencia(f.canales.rappi.real, f.canales.rappi.portal) !== null,
      )
    : filas;
  const ir = (id: number) => router.push(`${ruta}?s=${id}`, { scroll: false });

  if (!conDatos.length)
    return (
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <Vacio titulo="Todavía no hay precios del POS guardados">
          El corte de Sucursales empieza a guardarlos desde hoy; los días anteriores aparecen cuando se
          vuelven a cortar.
        </Vacio>
      </div>
    );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="placa px-3 py-1.5 text-sm text-muted-foreground">
            <span className="font-semibold text-ink tabular">{conDatos.length}</span> sucursales con precios ·{' '}
            <span className="font-semibold text-ink tabular">{especiales.length}</span> con lista distinta al
            estándar
          </p>
          <p className="text-xs text-muted-foreground">
            Del {fecha(periodo.desde)} al {fecha(periodo.hasta)}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => exportar(ordenadas, actual, filas)}
          >
            <Download /> Exportar a Excel
          </Button>
        </div>
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="max-h-[22rem] overflow-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Sucursal</th>
                  <th>Ciudad</th>
                  <th>Lista</th>
                  <th className="text-right">Lista vs estándar</th>
                  <th className="text-right">Distintos al estándar</th>
                  <th className="text-right">Distintos a su lista</th>
                  <th className="text-right">Con precio real</th>
                </tr>
              </thead>
              <tbody>
                {ordenadas.map((s) => (
                  <tr
                    key={s.companyId}
                    onClick={() => ir(s.companyId)}
                    aria-selected={s.companyId === elegida}
                    className={`cursor-pointer ${s.companyId === elegida ? 'bg-surface-2' : ''}`}
                  >
                    <td className="font-semibold">{s.nombre}</td>
                    <td className="text-ink-2">{s.ciudad}</td>
                    <td>
                      <Insignia className={s.lista === 'A' ? '' : 'border-crema-strong/40 text-crema-strong'}>
                        {s.lista}
                      </Insignia>
                    </td>
                    <td className="text-right tabular">
                      {s.factor !== null && s.factor !== 1 ? (
                        <Insignia className="border-crema-strong/40 text-crema-strong">
                          {factor(s.factor)}
                        </Insignia>
                      ) : (
                        <span className="text-muted-foreground">{factor(s.factor)}</span>
                      )}
                    </td>
                    <td className="text-right tabular">{s.distintas}</td>
                    <td className="text-right tabular">{s.distintasPortal}</td>
                    <td className="text-right tabular">{s.conPrecio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {actual && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              Sucursal
              <select
                className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm"
                value={actual.companyId}
                onChange={(e) => ir(Number(e.target.value))}
              >
                {[...sucursales]
                  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
                  .map((s) => (
                    <option key={s.companyId} value={s.companyId}>
                      {s.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <Insignia>Lista {actual.lista}</Insignia>
            <Insignia>Cobra {factor(actual.factor)} vs estándar</Insignia>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={soloDistintas}
                onChange={(e) => setSoloDistintas(e.target.checked)}
              />
              Solo precios distintos
            </label>
            <p className="ml-auto text-xs text-muted-foreground">
              <span className="font-semibold text-ink tabular">{visibles.length}</span> de {filas.length}{' '}
              filas
            </p>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div className="overflow-x-auto">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Tamaño</th>
                    <th className="text-right">Costo</th>
                    <th className="text-right">Lista {actual.lista}</th>
                    <th className="text-right">Margen lista</th>
                    <th className="text-right">Real POS</th>
                    <th className="text-right">vs lista</th>
                    <th className="text-right">vs estándar</th>
                    <th className="text-right">Margen real</th>
                    <th className="text-right">Rappi lista {actual.lista}</th>
                    <th className="text-right">Rappi real</th>
                    <th className="text-right">vs lista</th>
                    <th className="text-right">Margen Rappi</th>
                    <th className="text-right">Último día</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((f) => {
                    const p = f.canales.pos;
                    const r = f.canales.rappi;
                    return (
                      <tr key={`${f.producto_id}:${f.tamano}`}>
                        <td>
                          <span className="font-semibold">{f.producto}</span>
                          <span className="block text-xs text-muted-foreground">
                            {f.categoria} · {f.codigo}
                          </span>
                        </td>
                        <td className="text-ink-2">{f.tamano}</td>
                        <td className="text-right tabular">{dinero(f.costo)}</td>
                        <td className="text-right tabular">{p.portal === null ? '—' : dinero(p.portal)}</td>
                        <td className="text-right tabular">{porcentaje(p.margenLista)}</td>
                        <td className="text-right tabular font-semibold">
                          {p.real === null ? (
                            <span className="text-muted-foreground">Sin venta</span>
                          ) : (
                            dinero(p.real)
                          )}
                        </td>
                        <td className="text-right tabular">
                          <Dif real={p.real} contra={p.portal} />
                        </td>
                        <td className="text-right tabular">
                          <Dif real={p.real} contra={p.estandar} />
                        </td>
                        <td className="text-right tabular">{porcentaje(p.margenReal)}</td>
                        <td className="text-right tabular">{r.portal === null ? '—' : dinero(r.portal)}</td>
                        <td className="text-right tabular">{r.real === null ? '—' : dinero(r.real)}</td>
                        <td className="text-right tabular">
                          <Dif real={r.real} contra={r.portal} />
                        </td>
                        <td className="text-right tabular">{porcentaje(r.margenReal)}</td>
                        <td className="text-right text-xs text-muted-foreground">
                          {fecha(p.fecha ?? r.fecha)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!visibles.length && <Vacio titulo="Sin filas con esos filtros" />}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Lista: el precio de la lista de la sucursal en Costeo (A, B o C), en Mostrador/App y en Rappi.
            Real POS: precio que más se cobró el último día con venta (Mostrador o App), sin descuentos.
            Grande = precio base + cargo de «Large». Estándar: el precio real que cobran más sucursales.
            Margen bruto = venta sin IVA − costo − envase.
          </p>
        </section>
      )}
    </div>
  );
}
