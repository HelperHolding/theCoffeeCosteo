import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdenesNacionalVista } from '../../components/sucursales/ordenes-nacional';
import { DescargarExcel, ProveedorReporte } from '../../components/portal/reporte-excel';
import * as libro from '../../lib/reportes/excel';
import {
  diasDelRango,
  diasPermitidos,
  diasSimultaneos,
  juntarOrdenes,
  sucursalesPermitidas,
  ubicarPagina,
} from '../../lib/sucursales/ordenes-rango';
import type { RespuestaOrdenes } from '../../lib/sucursales/ordenes';
import { sucursalesConfiguradas } from '../../lib/sucursales/config';
import { ordenesSinteticas } from './vista/ordenes-sintetico';

const ELEGIBLES = sucursalesConfiguradas.filter((s) => [513, 514, 515, 612].includes(s.companyId));
const dia = (fecha: string, extra = '') =>
  ordenesSinteticas(ELEGIBLES, new URLSearchParams(`fecha=${fecha}${extra}`));

describe('Órdenes de varios días', () => {
  const dias = diasDelRango('2026-11-29', '2026-12-02');

  it('días del más reciente al más antiguo, cruzando de mes', () => {
    expect(dias).toEqual(['2026-12-02', '2026-12-01', '2026-11-30', '2026-11-29']);
    expect(diasDelRango('2026-12-02', '2026-12-02')).toEqual(['2026-12-02']);
  });

  it('límite por sucursales: una semana con todas, dos meses con pocas', () => {
    expect([92, 200, 22, 11, 1, 0].map(diasPermitidos)).toEqual([7, 7, 31, 62, 62, 62]);
    expect(diasPermitidos(sucursalesPermitidas(31))).toBeGreaterThanOrEqual(31);
    expect([1, 2, 3, 5, 92].map(diasSimultaneos)).toEqual([4, 4, 2, 1, 1]);
  });

  it('los totales son la suma de los días', () => {
    const r = dias.map((f) => dia(f));
    const j = juntarOrdenes(r);
    expect(j.total).toBe(r.reduce((s, d) => s + d.total, 0));
    expect(j.resumen.cobradoCent).toBe(r.reduce((s, d) => s + d.resumen.cobradoCent, 0));
    expect(j.sucursales).toBe(4);
  });

  it('las páginas recorren todas las órdenes una vez, en orden y saltando los días sin órdenes', () => {
    const r = dias.map((f, i) => (i === 1 ? { ...dia(f), total: 0, paginas: 1, ordenes: [] } : dia(f)));
    const j = juntarOrdenes(r);
    const vistos: string[] = [];
    for (let p = 1; p <= j.paginas; p++) {
      const l = ubicarPagina(r, p)!;
      expect(l.antes).toBe(vistos.length);
      vistos.push(...dia(l.fecha, `&pagina=${l.pagina}`).ordenes.map((o) => `${o.fecha}${o.hora}|${o.id}`));
    }
    expect(vistos).toHaveLength(j.total);
    expect(new Set(vistos).size).toBe(j.total);
    const horas = vistos.map((x) => x.split('|')[0]);
    expect(horas).toEqual([...horas].sort().reverse());
    expect(ubicarPagina(r, j.paginas + 1)).toBeNull();
  });
});

describe('Filtros de Órdenes', () => {
  let pedidas: URLSearchParams[];
  let soltar: (() => void)[];
  let detener: boolean;
  let falla: string | null;
  let respuesta: (r: RespuestaOrdenes, q: URLSearchParams) => RespuestaOrdenes;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-23T18:00:00Z') });
    pedidas = [];
    soltar = [];
    detener = false;
    falla = null;
    respuesta = (r) => r;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (u: string, o?: RequestInit) => {
        const q = new URL(u, 'http://localhost').searchParams;
        pedidas.push(q);
        if (detener)
          await new Promise<void>((ok, no) => {
            soltar.push(ok);
            o?.signal?.addEventListener('abort', () => no(new DOMException('', 'AbortError')));
          });
        if (falla === q.get('fecha')) return Response.json({ error: 'Tardó demasiado.' }, { status: 504 });
        return Response.json(respuesta(ordenesSinteticas(ELEGIBLES, q), q));
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const montar = () =>
    render(
      <ProveedorReporte>
        <DescargarExcel titulo="Tablero" vista="Órdenes" />
        <OrdenesNacionalVista sucursales={ELEGIBLES} />
      </ProveedorReporte>,
    );
  const campo = (n: string) => screen.getByLabelText(n) as HTMLInputElement;
  const poner = (n: string, value: string) => fireEvent.change(campo(n), { target: { value } });
  const abrir = (n: RegExp) => fireEvent.click(screen.getByRole('button', { name: n }));
  const cerrar = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  const marcar = (grupo: string, opcion: string) =>
    fireEvent.click(within(screen.getByRole('group', { name: grupo })).getByLabelText(opcion));
  const pasar = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const listo = () => waitFor(() => expect(screen.getByText('Cobrado', { selector: 'dt' })).toBeTruthy());
  const excel = () => screen.getByRole('button', { name: /Descargar Excel/ }) as HTMLButtonElement;

  it('abre en hoy y se puede filtrar antes de que llegue la primera lectura', async () => {
    detener = true;
    montar();
    expect([campo('Desde').value, campo('Hasta').value]).toEqual(['2026-12-23', '2026-12-23']);
    abrir(/^Sucursal: Todas \(4\)/);
    const lista = within(screen.getByRole('group', { name: 'Sucursal' }));
    expect(lista.getAllByRole('checkbox')).toHaveLength(4);
  });

  it('marcar varias seguidas no vacía la lista, conserva los nombres y hace una sola lectura', async () => {
    montar();
    await listo();
    detener = true;
    const antes = pedidas.length;
    abrir(/^Sucursal/);
    const grupo = () => within(screen.getByRole('group', { name: 'Sucursal' }));
    const textos = grupo()
      .getAllByRole('checkbox')
      .map((c) => c.closest('label')!.textContent!);
    for (const t of textos.slice(0, 3)) {
      marcar('Sucursal', t);
      await pasar(200);
      expect(
        grupo()
          .getAllByRole('checkbox')
          .map((c) => c.closest('label')!.textContent),
      ).toEqual(textos);
    }
    expect(pedidas.length).toBe(antes);
    await pasar(700);
    expect(pedidas.length).toBe(antes + 1);
    // Con la lectura en camino siguen la lista completa y las tres marcas.
    expect(grupo().getAllByRole('checkbox')).toHaveLength(4);
    expect(grupo().getAllByRole('checkbox', { checked: true })).toHaveLength(3);
  });

  it('todas las combinaciones: cambiar un filtro conserva los demás y la petición los lleva todos', async () => {
    // Un renglón por día: aquí importan los filtros, no la tabla.
    respuesta = (r) => ({ ...r, ordenes: r.ordenes.slice(0, 1) });
    montar();
    await listo();
    const nombre = ELEGIBLES[0].nombre.replace(/^The Coffee /, '');
    const pasos: Record<string, () => void> = {
      fechas: () => {
        poner('Desde', '2026-12-20');
        poner('Hasta', '2026-12-22');
      },
      horario: () => {
        poner('Hora inicial', '09:00');
        poner('Hora final', '18:30');
      },
      sucursal: () => {
        abrir(/^Sucursal/);
        marcar('Sucursal', nombre);
        cerrar();
      },
      forma: () => {
        abrir(/^Forma de pago/);
        marcar('Forma de pago', 'RAPPI');
        marcar('Forma de pago', 'TABLET - CARD');
        cerrar();
      },
    };
    const orden = Object.keys(pasos);
    const permutar = (xs: string[]): string[][] =>
      xs.length < 2 ? [xs] : xs.flatMap((x) => permutar(xs.filter((y) => y !== x)).map((r) => [x, ...r]));
    for (const caso of permutar(orden)) {
      for (const p of caso) {
        pasos[p]();
        await pasar(100);
      }
      pedidas.length = 0;
      await pasar(700);
      await waitFor(() => expect(pedidas.length, caso.join()).toBe(3));
      expect(pedidas.map((q) => q.get('fecha')).sort()).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
      for (const q of pedidas) {
        expect(Object.fromEntries(q), caso.join()).toMatchObject({
          desde: '09:00',
          hasta: '18:30',
          sucursal: String(ELEGIBLES[0].companyId),
          forma: 'RAPPI,TABLET - CARD',
          solo: '1',
        });
      }
      expect(campo('Desde').value).toBe('2026-12-20');
      expect(campo('Hasta').value).toBe('2026-12-22');
      expect(screen.getByRole('button', { name: `Sucursal: ${nombre}` })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Forma de pago: 2 formas de pago' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
      expect(campo('Hora final').value).toBe('23:59');
      expect(screen.getByRole('button', { name: 'Sucursal: Todas (4)' })).toBeTruthy();
      await pasar(700);
    }
  });

  it('Ayer y Últimos 7 días solo mueven las fechas', async () => {
    montar();
    poner('Hora inicial', '10:00');
    abrir(/^Forma de pago/);
    marcar('Forma de pago', 'RAPPI TURBO');
    cerrar();
    fireEvent.click(screen.getByRole('button', { name: 'Últimos 7 días' }));
    expect([campo('Desde').value, campo('Hasta').value]).toEqual(['2026-12-17', '2026-12-23']);
    fireEvent.click(screen.getByRole('button', { name: 'Ayer' }));
    expect([campo('Desde').value, campo('Hasta').value]).toEqual(['2026-12-22', '2026-12-22']);
    expect(campo('Hora inicial').value).toBe('10:00');
    expect(screen.getByRole('button', { name: 'Forma de pago: RAPPI TURBO' })).toBeTruthy();
  });

  it('un rango inválido se explica, no se lee y no borra lo elegido', async () => {
    montar();
    await listo();
    pedidas.length = 0;
    poner('Hasta', '2026-12-10');
    expect(screen.getByRole('alert').textContent).toBe('La fecha final es anterior a la inicial.');
    poner('Desde', '2026-09-01');
    expect(screen.getByRole('alert').textContent).toBe('El rango puede ser de hasta 62 días.');
    await pasar(700);
    expect(pedidas).toHaveLength(0);
    expect(campo('Desde').value).toBe('2026-09-01');
  });

  it('un día que falla no detiene a los demás, bloquea el Excel y se puede volver a leer', async () => {
    falla = '2026-12-21';
    montar();
    poner('Desde', '2026-12-20');
    poner('Hasta', '2026-12-22');
    await pasar(700);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('21 dic'));
    expect(excel().disabled).toBe(true);
    falla = null;
    pedidas.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Volver a leer' }));
    await waitFor(() => expect(excel().disabled).toBe(false));
    expect(pedidas.map((q) => q.get('fecha'))).toEqual(['2026-12-21']);
    // Al regresar a esta misma consulta después de otra se leen sus tres días, no solo el repetido.
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
    await pasar(700);
    pedidas.length = 0;
    poner('Desde', '2026-12-20');
    poner('Hasta', '2026-12-22');
    await pasar(700);
    await waitFor(() => expect(pedidas).toHaveLength(3));
  });

  it('cada pedido lleva el ID de Rappi en la tabla, y al abrirlo también su número de tienda', async () => {
    montar();
    await pasar(700);
    await listo();
    const { ordenes } = dia('2026-12-23');
    const renglones = screen.getAllByRole('row').slice(1);
    const tiendaDe = new Map(ELEGIBLES.map((c) => [c.companyId, c.lookerStoreId]));
    for (const fuente of ['POS', 'Portal de Rappi'] as const) {
      const i = ordenes.findIndex((o) => o.fuente === fuente);
      expect(i).toBeGreaterThanOrEqual(0);
      const { idRappi, companyId } = ordenes[i];
      expect(idRappi).toMatch(/^MX\d+$/);
      expect(within(renglones[i]).getAllByRole('cell')[2].textContent).toBe(idRappi);
      fireEvent.click(within(renglones[i]).getByRole('button'));
      expect(screen.getByRole('dialog')).toHaveTextContent(`Tienda ${tiendaDe.get(companyId)} · `);
      expect(screen.getByRole('dialog')).toHaveTextContent(idRappi!);
      cerrar();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });

  it('el Excel lleva todas las órdenes del rango con sus filtros', async () => {
    const bajar = vi.spyOn(libro, 'descargarLibro').mockResolvedValue();
    montar();
    poner('Desde', '2026-12-20');
    poner('Hasta', '2026-12-22');
    await pasar(700);
    await waitFor(() => expect(excel().disabled).toBe(false));
    fireEvent.click(excel());
    await waitFor(() => expect(bajar).toHaveBeenCalled());
    const [hojas, meta] = bajar.mock.calls[0];
    const total = ['2026-12-20', '2026-12-21', '2026-12-22'].reduce((s, f) => s + dia(f).total, 0);
    expect(hojas.find((h) => h.nombre === 'Órdenes')!.filas).toHaveLength(total);
    expect(meta.filtros).toContainEqual(['Fechas', '2026-12-20 a 2026-12-22']);
    expect(meta.filtros).toContainEqual(['Órdenes', String(total)]);
  });

  it('las demás páginas se leen hasta la orden más nueva de la primera; si ya no coinciden, se dice', async () => {
    const primera = dia('2026-12-23');
    montar();
    await listo();
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    await waitFor(() => expect(pedidas.at(-1)!.get('pagina')).toBe('2'));
    expect(pedidas.at(-1)!.get('hastaId')).toBe(String(primera.hastaId));
    expect(pedidas.at(-1)!.get('hastaRappi')).toBe(String(primera.hastaRappi));
    await waitFor(() => expect(screen.getByText(/^51–/)).toBeTruthy());
    expect(screen.queryByText(/ya no coincide/)).toBeNull();
    // La siguiente página llega sin una sucursal que falló.
    respuesta = (r, q) => (q.get('pagina') === '3' ? { ...r, total: r.total - 30 } : r);
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    expect(await screen.findByText(/ya no coincide/)).toBeTruthy();
    respuesta = (r) => r;
    fireEvent.click(screen.getByRole('button', { name: 'Volver a leer el día' }));
    await waitFor(() => expect(screen.queryByText(/ya no coincide/)).toBeNull());
  });

  it('una forma de pago que solo salió en una lectura no se borra de la lista mientras llega la siguiente', async () => {
    respuesta = (r) => ({ ...r, formas: [...r.formas, 'Sin dato'] });
    montar();
    await listo();
    abrir(/^Forma de pago/);
    detener = true;
    marcar('Forma de pago', 'RAPPI');
    await pasar(700);
    marcar('Forma de pago', 'Sin dato');
    expect(
      screen.getByRole('button', { name: 'Forma de pago: 2 formas de pago', hidden: true }),
    ).toBeTruthy();
  });

  it('con la pantalla abierta desde ayer, «Hoy» es hoy', async () => {
    montar();
    await listo();
    vi.setSystemTime(new Date('2026-12-24T18:00:00Z'));
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
    expect([campo('Desde').value, campo('Hasta').value]).toEqual(['2026-12-24', '2026-12-24']);
  });
});
