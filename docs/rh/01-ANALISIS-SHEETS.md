# Módulo RH — Análisis de los Sheets fuente

Corte: 2026-12-11. Se leyeron los dos libros completos (fórmulas, validaciones, dibujos y datos) desde la exportación del propio Google Sheets; no se modificó nada en ellos. Aquí no aparecen nombres de empleados, solo conteos.

| Libro | ID | Hojas |
|---|---|---|
| **DASHBOARD THE COFFEE RH** | `1YH6zLFoxztW1ZVDycCRCNpEgNy1LBcXA2pYi6o8v-hE` | Dashboard RH · Rotación · Contador base · Plantilla Autorizada · P.E. · Inputs · Cupones · Sheet6 |
| **DASHBOARD DODO RH** | `1IpMe7CmkEdMfb7lML4msoaT9AH4VIblve9ZUXes2x-4` | Dashboard RH · Contador base · Rotación · Plantilla Autorizada · Inputs |

> **Botones:** ningún libro tiene botones dibujados ni casillas. El único dibujo es el logo de The Coffee. Lo que se ve como “botones” son los **chips desplegables** (validación de datos): Sucursal, Turno (48 hrs / 24 hrs) y Estatus (Activo / Baja). El libro de Dodo usa el mismo logo de The Coffee.

---

## 1. Cómo está armado (The Coffee)

```
             IMPORTRANGE (libro externo "P.E. Sucursales")
                              │
                              ▼
 Inputs ──VLOOKUP──► Contador base ◄── captura (único lugar donde se edita gente)
 (sueldos por puesto)     │   │
                          │   └──COUNTIFS Baja + mes──► Rotación ──► Q1–Q4 / YTD
 Plantilla Autorizada ────┼──SUMIF──► Dashboard RH ◄── P.E. (presupuesto de mano de obra)
                          └──COUNTIFS Activo──┘          ▲
                                                         └─ Rotación lee I15 (plantilla total)
 Cupones (aislada) · Sheet6 (borrador)
```

### Contador base: la tabla madre
Hay una fila por persona, agrupada por sucursal con filas vacías entre grupos. Tiene 128 filas de datos.

| Col | Campo | Notas |
|---|---|---|
| A | Sucursal | desplegable con 12 sucursales |
| B | Nombre | |
| C | Puesto | texto libre: BARISTA, BARISTA MEDIO TURNO, GERENTE, VENDEDOR(A), VACANTE |
| D | Turno | desplegable: 48 hrs / 24 hrs |
| E | Estatus | desplegable: Activo / Baja |
| F | Fecha de ingreso | |
| G | Fecha de baja | |
| H | *“Fecha de Ingreso”* (mal rotulada) | en realidad es el **sueldo del puesto**: `VLOOKUP(Puesto, Inputs!A:E, 5)` |
| I | “Sueldo Mnesual” | captura parcial (45 de 128 filas) con 3 valores: 9,556 / 3,822 / 14,000 |

### Plantilla Autorizada
Tiene una fila por sucursal con las columnas Gerente, Barista y Barista MT, y su suma en F (plantilla). Son 12 sucursales; HP Forum autoriza 2 y Forum Tlaquepaque 3.

### Dashboard RH (la vista actual)
Tiene una fila por sucursal (11; **falta HP Forum**) con estas columnas:
- **Nómina mensual** (B): se captura a mano.
- **Presupuesto** (D): viene de `P.E.` (mano de obra directa).
- **Quincena** (C = D/2).
- **Diferencia** (E = D − B).
- **Puestos autorizados** (F–H): `SUMIF` a Plantilla.
- **Plantilla** (I).
- **Activos** (J): `COUNTIFS` a Contador base.
- **% Cobertura** (K = J/I).
- **Faltantes** (M = I − J).

Los totales están en la fila 15, el % de cobertura total en O8 y en B24:B36 hay un bloque suelto de nóminas tipo.

### Rotación
Tiene 14 bloques mensuales, de nov-2025 a dic-2026, con una fila por sucursal:
- **Bajas del mes**: `COUNTIFS(Estatus="Baja", Sucursal, Fecha de baja dentro del mes)`.
- **Rotación**: bajas ÷ plantilla autorizada de la sucursal.

Arriba están la **Rotación YTD** (`bajas de ene–dic 2026 ÷ 47`) y la de **Q1–Q4**. La primera lista de sucursales usa `UNIQUE(FILTER())`; los demás meses se capturaron a mano.

### P.E. (punto de equilibrio)
Hace `IMPORTRANGE` de **otro libro** (“P.E. Sucursales”, `1uz2MFfeePqurPlRbafh7jGTCyH7T0YWQ9_sYZPdnMrs`). Es un P&L estimado por sucursal con estos renglones:
- Venta de sucursal y venta de Rappi.
- Costo de venta del 33 %.
- Costos fijos: mano de obra directa, renta, luz, etc.
- Costos variables y EBITDA.

RH solo usa el renglón 18 (mano de obra) como presupuesto.

### Inputs
Tabla de sueldos por puesto (+13 % de carga):
- Barista: 13,600.
- Barista medio turno: 7,200.
- Gerente: 18,600.

También tiene la **nómina tipo** de 3 configuraciones de plantilla: 51,987 / 58,749 / 65,511.

### Cupones
Unos 120 códigos de descuento para empleados, de 3 tipos:
- 100 % en bebida.
- 40 % en alimentos.
- 40 % en el consumo total.

No conecta con ninguna otra hoja.

---

## 2. Cómo está armado (Dodo)

Es **una copia del mismo libro, a medio adaptar**:
- La sucursal es una sola: **LA CALMA**. Los puestos son Gerente / Subgerente / Operativo, con una plantilla de 7, 6 activos y 85.7 % de cobertura.
- **No tiene hoja P.E.**, así que Presupuesto, Quincena y Diferencia dan `#REF!`.
- **Contador base sigue trayendo a la gente de The Coffee**: de 74 filas, solo 7 son de La Calma.
- **Inputs no tiene sueldos** de Subgerente ni de Operativo, así que la columna H queda vacía para esos puestos.
- **Rotación** tiene una sola fila, que apunta a `A98` (vacía), así que no calcula nada.

→ Para que funcione solo, hay que limpiarlo: quitar a la gente de The Coffee, cargar sueldos de Dodo y decidir si tendrá presupuesto (P.E.).

---

## 3. Errores y riesgos encontrados (The Coffee)

| # | Dónde | Problema | Efecto |
|---|---|---|---|
| 1 | Dashboard D4 y D5 | apuntan a `P.E.!D13`/`E13` (**Total ventas**) en vez del renglón 18 (mano de obra) | Chapu 67 y Ciudad Granja muestran un presupuesto de 212k y 199k; el total sale en 887k en lugar de ~580k |
| 2 | Dashboard D6:D13 | presupuesto escrito a mano, no ligado a P.E. | se desfasa cuando cambie el P.E. |
| 3 | Dashboard | **HP Forum no aparece** (sí está en Plantilla y Contador) | plantilla total 47 en vez de 49 |
| 4 | Rotación C28 | apunta a la hoja `'Base de Contador'`, que no existe | error en el bloque de diciembre |
| 5 | Rotación R14:R17 | plantilla de Q1–Q4 fija en 43, y YTD usa 47 | rotación trimestral inconsistente |
| 6 | Rotación vs Contador | la suma de Rotación da 71 bajas; Contador tiene 79 | hay bajas sin fecha o fuera de rango |
| 7 | Contador base | 5 bajas sin fecha · 1 activo con fecha de baja · 1 baja anterior a su ingreso | rotación y antigüedad mal calculadas |
| 8 | Contador base | puestos con espacios (“BARISTA ”) y sucursal “HP FORUM ” con espacio | conteos y VLOOKUP fallan en silencio |
| 9 | Contador base H | rotulada “Fecha de Ingreso”, pero es sueldo | confusión al capturar |
| 10 | Dashboard J3 | busca `"ACTIVO"` y el resto busca `"Activo"` | funciona (COUNTIFS ignora mayúsculas), pero es frágil |
| 11 | Aleden | 5 activos con 4 autorizados (125 %) | ¿sobreplantilla real o falta dar una baja? |

La plataforma **no va a leer las celdas del Dashboard**. Va a recalcular todo desde Contador base, Plantilla, Inputs y P.E., así que los errores 1–6 no le pegan. Los errores 7–8 sí se reportarían en un panel de **“Calidad de captura”** para que RH los corrija en el Sheet.

---

## 4. Lo que ya dicen los datos (The Coffee, corte hoy)

- **44 activos** contra **47** autorizados → **93.6 % de cobertura**. Hay 4 vacantes (Ciudad Granja, Namora, Ottawa y Ventura) y Aleden tiene una persona de más, así que el neto es 3.
- **79 bajas** registradas desde 2025; las de 2026 con fecha suman **61**, cerca del **130 % de la plantilla** (rotación anual). El Sheet muestra 128 % porque su suma da 60.
- **Antigüedad al irse: mediana de 92 días.** El **25 % se va en el primer mes** (18 de 73) y la **mitad antes de 3 meses** (36 de 73).
- Antigüedad mediana de los activos: **161 días**.
- Picos de bajas: dic-2025 (11), jun-2026 (9), jul-2026 (11) y nov-2026 (9).
- Por puesto: 61 de las bajas son de Barista, 7 de Barista medio turno y 5 de Gerente.

---

## 5. Paneles propuestos (por libro, con el mismo diseño)

**Arriba: KPIs**
- Activos / autorizados.
- % de cobertura.
- Vacantes.
- Rotación del mes y YTD.
- Antigüedad mediana.
- Nómina contra presupuesto.

**Paneles**
1. **Cobertura por sucursal**: barras de activos contra autorizados, con color por estado (completa / falta / sobra).
2. **Mapa de calor de rotación**: sucursal × mes, con el % de bajas ÷ plantilla.
3. **Altas contra bajas por mes**: barras opuestas con una línea de plantilla neta.
4. **Curva de permanencia**: % que sigue activo a 30, 60, 90, 180 y 365 días. Es el dato más fuerte que no está en el Sheet.
5. **Antigüedad de los activos**: distribución en tramos (<1 m, 1–3 m, 3–6 m, 6–12 m, >1 año).
6. **Rotación por puesto y turno**: Barista / MT / Gerente × 48 h / 24 h.
7. **Nómina contra presupuesto**: por sucursal, y nómina ÷ venta estimada (% de labor) con los datos de P.E.
8. **Costo de la rotación**: bajas × costo estimado de reemplazo (días sin cubrir × sueldo diario).
9. **Calidad de captura**: lista de filas con un problema (fecha faltante, puesto con espacios, activo con fecha de baja) y un enlace a esa fila del Sheet.
10. **Tabla de plantilla**: por sucursal, con filtros, sin datos sensibles a la vista (el nombre solo para los 4 con acceso).

**Estadísticas extra que se pueden sacar**
- Tiempo promedio para cubrir una vacante.
- Cohortes por mes de ingreso.
- Rotación temprana (<30 días) por sucursal: indica problemas de inducción o de gerente.
- Proporción de medio turno.
- Estacionalidad de bajas.
- Pronóstico de contratación del mes con la rotación promedio.

---

## 6. Sincronización Sheet → plataforma (“en vivo”)

El Sheet sigue siendo **el único lugar donde se edita**. La plataforma solo lee.

**Propuesta recomendada**
1. **Lectura directa con la API de Google Sheets**, usando una cuenta de servicio de Google Cloud. Cada libro se comparte con esa cuenta como **Lector** (un paso tuyo). Los ID de los dos libros quedan en configuración, cada uno por separado.
2. **Caché corto (~60 s) y botón “Actualizar ahora”** en el tablero.
3. **Instantáneo (opcional):** un Apps Script con disparador *al editar* en cada Sheet avisa a la plataforma, que refresca en segundos. Hay que pegarlo una vez en *Extensiones → Apps Script*; te lo dejo listo.
4. **Fotografía diaria en Supabase** (cron de Vercel). Sirve para no perder historia si alguien borra filas o cambia un estatus, y permite ver tendencias de plantilla día a día.

**Libro P.E. externo:** la cuenta de servicio también necesita acceso de lectura a “P.E. Sucursales”, o se lee el P.E. ya importado en la hoja `P.E.`.

---

## 7. Acceso

Por ahora el módulo **RH** será visible solo para: **Carlos, Halim, Ernesto (Cacho) y Sebastián Cervera**. Faltaría confirmar con qué correo entra cada uno al portal.

---

## 8. Preguntas abiertas

1. ¿“DASHBOARD THE COFFEE RH” es el libro de **Helper Holding corporativo**? Lo que trae son las 12 sucursales de The Coffee GDL, no personal de corporativo.
2. Dodo: ¿limpian el Contador (quitar a The Coffee) y cargan sueldos de Subgerente/Operativo, o lo hago yo filtrando solo sus sucursales?
3. ¿Arreglamos en el Sheet los errores 1–5, o solo los ignora la plataforma?
4. ¿Agregamos a Contador base una columna opcional de **motivo de baja**? Desbloquearía el análisis de causas.
5. ¿Los cupones entran al tablero, por ejemplo cuántos se asignaron por sucursal, o se quedan fuera?
