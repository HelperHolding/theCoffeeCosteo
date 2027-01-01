import './reloj';
import { createRoot } from 'react-dom/client';
import { EditorReceta } from '../../../components/recetas/editor-receta';
import { TablaResumen } from '../../../components/portal/tabla-resumen';
import type { Resumen } from '../../../lib/supabase/database.types';
import '../../../app/globals.css';
import { VistaCatalogo } from './catalogo';
import { VistaHistoricoCosteo } from './historico-costeo';
import { VistaChat } from './chat';
import { VistaModulos } from './modulos';
import { VistaExpediente, VistaTiendas } from './crm';
import { VISTAS_CRM, VistaExpedienteUnificado, VistaPipeline } from './crm-unificado';
import { VistaSucursales } from './sucursales';
import { VistaTableroGuadalajara, VistaTableroMexico } from './tablero-mexico';
import { VistaBi } from './bi';
import { VistaRh } from './rh';
import { VistaFranquiciatarios } from './franquiciatarios';
import { VistaPanelFranq } from './franq-panel';
import { VistaSoporte_ } from './soporte';
import { VistaQuePedir } from './que-pedir';
import { VistaInventarioCom } from './inventario-com';
import { VistaListasSucursal } from './listas-sucursal';
import { VistaEncabezadoReportes } from './encabezado-reportes';
import { CalculadoraPromociones } from '../../../components/recetas/calculadora-promociones';
// Americano Grande con los números del Excel de márgenes (comisión sobre precio con IVA).
const americano = (canal: string, orden: number, precio: number, comision: number, envase: number) => {
  const neta = precio / 1.16;
  return {
    producto_id: 'p',
    producto: 'Americano',
    activo: true,
    categoria: 'Hot',
    tamano_id: 'g',
    tamano: 'Grande',
    tamano_orden: 2,
    canal_id: canal,
    canal,
    canal_orden: orden,
    costo: 11.2,
    precio_calculado: precio,
    precio_canal: precio,
    precio_manual: null,
    margen_bruto: neta - 11.2 - envase,
    margen: neta - precio * comision - 11.2 - envase,
    margen_pct: (neta - precio * comision - 11.2 - envase) / neta,
    margen_objetivo: 0.55,
  } as Resumen;
};
const filas = [
  americano('Mostrador', 1, 62, 0, 0),
  americano('Rappi', 2, 69, 0.18, 6.14),
  americano('App propia', 3, 62, 0, 0),
];
// ?noche: modo noche del muro para revisar el tema oscuro sin tocar localStorage.
if (window.location.search.includes('noche')) document.documentElement.setAttribute('data-luz', 'noche');
const vistaCrm = VISTAS_CRM[new URLSearchParams(window.location.search).get('vista-crm') ?? ''];
createRoot(document.getElementById('root')!).render(
  vistaCrm ? (
    vistaCrm()
  ) : new URLSearchParams(window.location.search).has('encabezado-reportes') ? (
    <VistaEncabezadoReportes />
  ) : new URLSearchParams(window.location.search).has('vista-rh') ? (
    <VistaRh />
  ) : new URLSearchParams(window.location.search).has('historico-costeo') ? (
    <VistaHistoricoCosteo />
  ) : new URLSearchParams(window.location.search).has('listas-costeo') ? (
    <VistaListasSucursal />
  ) : new URLSearchParams(window.location.search).has('inventario-com') ? (
    <VistaInventarioCom />
  ) : new URLSearchParams(window.location.search).has('que-pedir') ? (
    <VistaQuePedir />
  ) : new URLSearchParams(window.location.search).has('soporte') ? (
    <VistaSoporte_ />
  ) : new URLSearchParams(window.location.search).has('franq-panel') ? (
    <VistaPanelFranq />
  ) : new URLSearchParams(window.location.search).has('franquiciatarios') ? (
    <VistaFranquiciatarios />
  ) : window.location.search.includes('pipeline') ? (
    <VistaPipeline />
  ) : window.location.search.includes('expediente-unificado') ? (
    <VistaExpedienteUnificado />
  ) : new URLSearchParams(window.location.search).has('bi') ? (
    <VistaBi />
  ) : window.location.search.includes('tablero-mexico') ? (
    <VistaTableroMexico />
  ) : window.location.search.includes('tablero-guadalajara') ? (
    <VistaTableroGuadalajara />
  ) : window.location.search.includes('sucursales') ? (
    <VistaSucursales />
  ) : window.location.search.includes('chat') ? (
    <VistaChat />
  ) : window.location.search.includes('tiendas') ? (
    <VistaTiendas />
  ) : window.location.search.includes('expediente') ? (
    <VistaExpediente />
  ) : window.location.search.includes('modulos') ? (
    <VistaModulos seccion="inicio" />
  ) : window.location.search.includes('crm') ? (
    <VistaModulos seccion="crm" />
  ) : window.location.search.includes('catalogo') ? (
    <VistaCatalogo />
  ) : window.location.search.includes('calculadora') ? (
    <main className="max-w-6xl mx-auto p-6 space-y-6">
      <p className="aviso">PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth ni conexión a bases de datos</p>
      <CalculadoraPromociones
        productos={[
          { id: 'a:u', nombre: 'Americano · Único', costo: 9.5, precioLista: 52 },
          { id: 'c:u', nombre: 'Croissant · Único', costo: 14.2, precioLista: 58 },
          { id: 'l:g', nombre: 'Latte · Grande', costo: 16.8, precioLista: 72 },
          { id: 'n:u', nombre: 'Nuevo · Único', costo: null, precioLista: 40 },
        ]}
        canales={[
          { id: 'm', nombre: 'Mostrador', comisionPct: 0, costoEnvase: 0 },
          { id: 'r', nombre: 'Rappi', comisionPct: 18, costoEnvase: 6.14 },
        ]}
        ivaDefault={16}
        objetivoDefault={55}
      />
    </main>
  ) : (
    <main className="max-w-6xl mx-auto p-6 space-y-6">
      <p className="aviso">PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth ni conexión a bases de datos</p>
      <h1>Resumen y editor de recetas</h1>
      <TablaResumen filas={filas} alertas={[]} />
      <EditorReceta
        inicial={{
          nombre: 'Latte de prueba',
          tipo: 'producto',
          categoria_id: 'c',
          rendimiento: null,
          unidad_rendimiento: null,
          activo: true,
          tamanos: ['t', 'ch', 'g'],
          lineas: [
            {
              insumo_id: 'cafe',
              subreceta_id: null,
              orden: 0,
              cantidades: [
                { tamano_id: 't', cantidad: 18 },
                { tamano_id: 'ch', cantidad: 7 },
                { tamano_id: 'g', cantidad: 14 },
              ],
            },
          ],
        }}
        categorias={[{ id: 'c', nombre: 'Bebidas', activo: true }]}
        tamanos={[
          { id: 't', nombre: 'Único', orden: 1 },
          { id: 'ch', nombre: 'Chica', orden: 2 },
          { id: 'g', nombre: 'Grande', orden: 3 },
        ]}
        opciones={[
          { id: 'cafe', nombre: 'Café', tipo: 'insumo', unidad: 'gr', costo: 0.3, activo: true },
          { id: 'leche', nombre: 'Leche', tipo: 'insumo', unidad: 'ml', costo: 0.024, activo: true },
          { id: 'mix', nombre: 'Mix chocolate', tipo: 'subreceta', unidad: 'ml', costo: 0.08, activo: true },
        ]}
        editable
      />
    </main>
  ),
);
