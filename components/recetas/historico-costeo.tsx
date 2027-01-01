'use client';
import { useState, useTransition } from 'react';
import { Download, Save } from 'lucide-react';
import { guardarCorte } from '@/app/(portal)/costeo/historico/actions';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { BASE } from '@/lib/ruta';
import { corteDeFecha, fechaHoraMexico, fechaLarga, type Corte } from '@/lib/recetas/cortes';

const ruta = (c: Corte | null) => `${BASE}/api/recetas/exportar/excel${c ? `?corte=${c.id}` : ''}`;

export function HistoricoCosteo({ cortes, hoy }: { cortes: Corte[]; hoy: string }) {
  const [fecha, setFecha] = useState(hoy);
  const [nombre, setNombre] = useState('');
  const [aviso, setAviso] = useState<{ error: boolean; texto: string } | null>(null);
  const [pendiente, iniciar] = useTransition();
  const primero = cortes.at(-1)?.fecha;
  const esHoy = fecha === hoy;
  const valida = fecha !== '' && fecha <= hoy;
  const vigente = valida && !esHoy ? corteDeFecha(cortes, fecha) : null;

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    iniciar(async () => {
      try {
        const r = await guardarCorte(nombre);
        setAviso(r.error ? { error: true, texto: r.error } : { error: false, texto: 'Corte guardado.' });
        if (!r.error) setNombre('');
      } catch {
        setAviso({ error: true, texto: 'No se pudo guardar el corte. Intenta de nuevo.' });
      }
    });
  }

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Bajar el Excel de una fecha">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="fecha-corte">Fecha</label>
              <input
                id="fecha-corte"
                type="date"
                value={fecha}
                min={primero}
                max={hoy}
                onChange={(e) => setFecha(e.target.value)}
              />
            </div>
            {valida && (esHoy || vigente) ? (
              <Button asChild size="lg">
                <a href={ruta(vigente)} download>
                  <Download aria-hidden="true" />
                  Descargar Excel
                </a>
              </Button>
            ) : (
              <Button size="lg" disabled>
                <Download aria-hidden="true" />
                Descargar Excel
              </Button>
            )}
          </div>
          <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
            {!valida
              ? 'Elige una fecha que no sea futura.'
              : esHoy
                ? 'Hoy: los datos como están ahora.'
                : vigente
                  ? vigente.fecha === fecha
                    ? 'Como quedó al último corte de ese día.'
                    : `Sin cambios desde el corte del ${fechaLarga(vigente.fecha)}.`
                  : primero
                    ? `No hay datos de esa fecha: el histórico empieza el ${fechaLarga(primero)}.`
                    : 'Aún no hay cortes guardados.'}
          </p>
        </Tarjeta>
        <Tarjeta titulo="Guardar un corte ahora">
          <form onSubmit={guardar} className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label htmlFor="nombre-corte">Nombre</label>
              <input
                id="nombre-corte"
                value={nombre}
                maxLength={80}
                required
                placeholder="Antes del alza de leche"
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" size="lg" pendiente={pendiente}>
              <Save aria-hidden="true" />
              Guardar corte
            </Button>
          </form>
          {aviso && (
            <p
              role={aviso.error ? 'alert' : 'status'}
              className={aviso.error ? 'error mt-3' : 'mt-3 text-sm'}
            >
              {aviso.texto}
            </p>
          )}
        </Tarjeta>
      </div>
      <Tarjeta titulo="Cortes guardados" cuerpo={false}>
        {cortes.length ? (
          <div className="relative mt-4 overflow-x-auto">
            <table className="tabla">
              <caption className="sr-only">Cortes guardados, del más reciente al más antiguo</caption>
              <thead>
                <tr>
                  <th scope="col">Guardado</th>
                  <th scope="col">Nombre</th>
                  <th scope="col">
                    <span className="sr-only">Descargar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cortes.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap tabular">{fechaHoraMexico(new Date(c.creado_en))}</td>
                    <td>{c.nombre ?? <span className="text-muted-foreground">Automático</span>}</td>
                    <td className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <a
                          href={ruta(c)}
                          download
                          aria-label={`Descargar Excel del corte del ${fechaHoraMexico(new Date(c.creado_en))}`}
                        >
                          <Download aria-hidden="true" />
                          Excel
                        </a>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Vacio titulo="Aún no hay cortes guardados" />
        )}
      </Tarjeta>
    </>
  );
}
