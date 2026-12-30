import type { ModoTiempo } from './tiempo';

/**
 * Sucursales operables en el portal. Solo las declaradas aquí se ofrecen como operativas:
 * además del permiso del usuario, cada una necesita moneda, zona horaria e interpretación de
 * `createdAt` revisadas. Agregar una sucursal es una decisión explícita, no una inferencia.
 */
export interface ConfigSucursal {
  /** company_id de la API The Coffee (identidad verificada contra /company/list/all). */
  companyId: number;
  /** lookerStoreId esperado (= número de tienda Jestor del CRM); se verifica contra la API. */
  lookerStoreId: number;
  nombre: string;
  /** Ciudad (zona metropolitana) para agrupar el Directorio. */
  ciudad: string;
  /** Municipio y colonia, como apoyo para reconocer la tienda (del CRM). */
  ubicacion?: string;
  /** La API no informa moneda: se configura por sucursal. */
  moneda: 'MXN';
  /** Zona IANA de la tienda, para "hoy" y "ahora". */
  zona: string;
  /** Cómo interpretar `createdAt`. Ver docs/sucursales/03 (pendiente de confirmar con el proveedor). */
  modoTiempo: ModoTiempo;
  /**
   * ¿Rappi por la API del POS (forma de pago RAPPI)? Desde el 2026-11-15 ninguna: ese Rappi no cuenta (conRappi) y el
   * Rappi viene solo del portal (rappiPortal). Sin Rappi no hay pestaña ni filtro de Rappi.
   */
  rappi: boolean;
  /**
   * Rappi leído del portal de Partners por el cron de n8n (docs/rappi-portal): se suma a Ventas, Costeo y Consumo con
   * las mismas reglas que el POS (lib/sucursales/rappi-pos.ts). Sus tiendas de Rappi viven en la tabla rappi_tiendas.
   */
  rappiPortal?: boolean;
  /** Texto del alcance de canales para esta sucursal. */
  alcance: string;
  /** TEMPORAL (pedido por Carlo, 2026-10-22): audio que suena en En vivo por cada pedido nuevo. */
  sonidoVenta?: string;
  /** Ubicación en el mapa del Tablero de ciudad (docs/sucursales/19). */
  coordenadas?: Coordenadas;
  /**
   * Número de apertura del sitio viejo (pedidos a la Comercializadora) cuando NO es el lookerStoreId. Casi siempre son
   * iguales; Sonata Puebla es la excepción (API 715, sitio viejo 714). El candado de nombre se sigue aplicando.
   */
  aperturaLegado?: number;
  /** Su nombre en el sitio viejo cuando no es el mismo que `nombre`: el candado de sus pedidos compara contra este. */
  nombreLegado?: string;
  /**
   * Primer día con venta normal (AAAA-MM-DD, sin pedidos de prueba) de las que abrieron con el portal en marcha. Un
   * periodo que empieza antes no sirve de base para el cambio: la sucursal aún no existía.
   */
  apertura?: string;
}

/**
 * Punto de la sucursal en el mapa de su ciudad. `precision` dice de dónde salió: la tienda o su plaza en OpenStreetMap,
 * su calle (la dirección del CRM sin número ubicable) o solo su colonia. Revisadas a mano contra la dirección del CRM
 * (docs/sucursales/19); las de calle o colonia se corrigen aquí si alguien da el punto exacto.
 */
export interface Coordenadas {
  lat: number;
  lon: number;
  precision: 'tienda' | 'plaza' | 'calle' | 'colonia';
}
const COORDENADAS: Record<number, Coordenadas> = {
  // Córdoba 2740, Providencia (Jardines de Providencia).
  532: { lat: 20.70238, lon: -103.38059, precision: 'calle' },
  // Av. Central Guillermo González Camarena 500, C.P. 45116 Zapopan: la calle no está en OSM; zona de Puerta de Hierro.
  384: { lat: 20.7095, lon: -103.42, precision: 'colonia' },
  // Av. Universidad 1011, Zapopan: la avenida corre de Royal Country a San Juan de Ocotán; el número no está en OSM.
  457: { lat: 20.7036, lon: -103.437, precision: 'calle' },
  // Av. de los Empresarios 62, Puerta de Hierro (Puerta Plata).
  459: { lat: 20.70825, lon: -103.41468, precision: 'calle' },
  // Calzada Central 270, Ciudad Granja.
  477: { lat: 20.67827, lon: -103.44659, precision: 'calle' },
  // Av. Chapultepec Norte 67, al norte de Av. Vallarta.
  515: { lat: 20.676, lon: -103.369, precision: 'calle' },
  // Av. Circunvalación Jorge Álvarez del Castillo 1433, Country Club.
  514: { lat: 20.6996, lon: -103.3725, precision: 'calle' },
  // Calle Ottawa 1560, Providencia.
  518: { lat: 20.69812, lon: -103.37747, precision: 'calle' },
  // Av. Chapultepec Sur 29: la tienda está en OSM (con otro nombre) justo al sur de Av. Vallarta.
  513: { lat: 20.67348, lon: -103.36842, precision: 'tienda' },
  // Av. Vallarta 3959, La Gran Plaza.
  567: { lat: 20.67362, lon: -103.40487, precision: 'plaza' },
  // Blvd. Marcelino García Barragán 2077, Forum Tlaquepaque (municipio de Guadalajara, Prados del Nilo).
  631: { lat: 20.64799, lon: -103.3207, precision: 'plaza' },
  // Plaza Sania, Av. Vallarta (Vallarta Poniente): centro del área «Plaza Sania» de OSM (way 493035825); el local
  // dentro de la plaza no está en OSM.
  808: { lat: 20.67527, lon: -103.39298, precision: 'plaza' },
};

/** Rappi no llega por la API del POS: se lee del portal de Rappi (docs/rappi-portal) y se suma a las ventas. */
const ALCANCE_POS_RAPPI_PORTAL =
  'Incluye Rappi, leído del portal de Rappi (tienda normal y Turbo) cada 10 minutos. Usa el filtro de origen para ver Mostrador, App o Rappi por separado.';

/** Sin Rappi en la API y todavía sin sus tiendas del portal: solo lo que cobra el POS. No se estima lo que falta. */
const ALCANCE_POS =
  'Ventas del POS: Mostrador y App. El Rappi de esta sucursal todavía no se lee del portal de Rappi, así que no se incluye ni se estima.';

/**
 * Sucursales que se dan de alta por lotes de 10 (docs/sucursales/15). En cada una, antes de entrar:
 * - nombre e id de la API = tienda del CRM (lookerStoreId = número Jestor);
 * - un día cerrado conciliado (venta = suma por productos, a lo más 2 ¢ de redondeo del proveedor);
 * - horario de sus pedidos posible en su zona (scripts/sucursales/validar-sucursal.ts).
 * Entran solo con el POS; su Rappi del portal se prende por lote (rappiPortal) cuando sus tiendas y su historial estén
 * cargados.
 */
const delPos =
  (ciudad: string, zona = 'America/Mexico_City') =>
  (companyId: number, lookerStoreId: number, nombre: string, ubicacion: string): ConfigSucursal => ({
    companyId,
    lookerStoreId,
    nombre,
    ciudad,
    ubicacion,
    moneda: 'MXN',
    zona,
    modoTiempo: 'local-etiquetada-z',
    rappi: false,
    alcance: ALCANCE_POS,
  });
const cdmx = delPos('Ciudad de México');
/** Zona metropolitana de Toluca (Toluca y Metepec). */
const toluca = delPos('Toluca');
const queretaro = delPos('Querétaro');
const aguascalientes = delPos('Aguascalientes');
const sanLuis = delPos('San Luis Potosí');
const colima = delPos('Colima');
const vallarta = delPos('Puerto Vallarta');
/** Zona metropolitana de Veracruz: Veracruz y Boca del Río. */
const veracruz = delPos('Veracruz');
const cancun = delPos('Cancún', 'America/Cancun');
const merida = delPos('Mérida', 'America/Merida');
const durango = delPos('Durango', 'America/Monterrey');
const leon = delPos('León');
/** Rappi del portal prendido en una sucursal del lote, con sus tiendas en rappi_tiendas y su historial cargados. */
const conPortal = (c: ConfigSucursal): ConfigSucursal => ({
  ...c,
  rappiPortal: true,
  alcance: ALCANCE_POS_RAPPI_PORTAL,
});

/**
 * Guadalajara (docs/sucursales/13 §F1), validadas el 2026-10-28 con scripts/sucursales/validar-sucursal.ts: nombre e
 * id de la API = tienda del CRM (lookerStoreId = número Jestor), día 27 conciliado (venta = suma por productos, a lo
 * más 1 ¢ de redondeo) y hora local de Guadalajara (último pedido de hoy ≤ hora actual).
 * Rappi no llega por la API del POS: se lee del portal de Partners (docs/rappi-portal; tiendas en el doc 07). Piloto
 * Namóra el 2026-10-29; las demás desde el 2026-11-02, con sus tiendas comprobadas en el filtro del portal.
 */
const gdl = (
  companyId: number,
  lookerStoreId: number,
  nombre: string,
  ubicacion: string,
): ConfigSucursal => ({
  companyId,
  lookerStoreId,
  nombre,
  ciudad: 'Guadalajara',
  ubicacion,
  moneda: 'MXN',
  zona: 'America/Mexico_City',
  modoTiempo: 'local-etiquetada-z',
  rappi: false,
  rappiPortal: true,
  alcance: ALCANCE_POS_RAPPI_PORTAL,
});

const configuradas: ConfigSucursal[] = [
  {
    companyId: 612,
    lookerStoreId: 477,
    nombre: 'Cd. Juárez',
    ciudad: 'Ciudad Juárez',
    moneda: 'MXN',
    // UTC−6 fijo: el POS no cambió de horario el 1 de noviembre de 2026 (EE. UU. sí). Desde ese día los pedidos llegan
    // una hora adelante de la hora local (3-nov: último pedido 17:25 a las 17:05 locales; apertura 8:35 en lugar de
    // 7:40). En verano UTC−6 es la hora local; en invierno el día del portal es el de los tickets (docs/sucursales/15).
    zona: 'Etc/GMT+6',
    modoTiempo: 'local-etiquetada-z',
    sonidoVenta: '/sonidos/venta-612.mp3', // TEMPORAL: "cuac" por cada venta
    // Rappi solo del portal desde el 2026-11-15 (Carlo): el de la API del POS ya no cuenta (conRappi).
    rappi: false,
    rappiPortal: true,
    alcance: ALCANCE_POS_RAPPI_PORTAL,
  },
  {
    // Validada el 2026-10-22 con scripts/sucursales/validar-sucursal.ts (docs/sucursales/10).
    // Zona distinta a la piloto: el último pedido (13:40) solo es posible en hora local de Cancún.
    companyId: 583,
    lookerStoreId: 498,
    nombre: 'Bonampak',
    ciudad: 'Cancún',
    moneda: 'MXN',
    zona: 'America/Cancun',
    modoTiempo: 'local-etiquetada-z',
    // Rappi solo del portal desde el 2026-11-15 (Carlo): tienda normal y Turbo; el de la API del POS ya no cuenta.
    rappi: false,
    rappiPortal: true,
    alcance: ALCANCE_POS_RAPPI_PORTAL,
  },
  {
    // Validada el 2026-10-22 (docs/sucursales/11): CRM "Darío- 455" (Zapopan). Su POS cobra Rappi (forma de pago RAPPI)
    // como «Generic»; desde el 2026-11-15 ese Rappi del POS no cuenta y solo se suma el del portal (conRappi).
    companyId: 532,
    lookerStoreId: 455,
    nombre: 'Rubén Darío',
    ciudad: 'Guadalajara',
    ubicacion: 'Providencia',
    moneda: 'MXN',
    zona: 'America/Mexico_City',
    modoTiempo: 'local-etiquetada-z',
    rappi: false,
    rappiPortal: true,
    alcance: ALCANCE_POS_RAPPI_PORTAL,
  },
  gdl(384, 301, 'Ventura', 'Zapopan · Puerta del Valle'),
  gdl(457, 355, 'Aleden', 'Zapopan · Av. Universidad'),
  gdl(459, 351, 'Legacy', 'Zapopan · Puerta de Hierro'),
  // API «The Coffee Ciudad Granja»; CRM «Granja- 382», Calz. Central 270-K01.
  gdl(477, 382, 'Granja', 'Zapopan · Granja'),
  gdl(515, 408, 'Chapu 67', 'Ladrón de Guevara'),
  // El encargo da «C. Mar Caspio 2024»; el CRM, Av. Jorge Álvarez del Castillo 1433. Ambas en Country Club; nombre y
  // Jestor 397 coinciden en API y CRM (docs/sucursales/13).
  gdl(514, 397, 'Essentia', 'Country Club'),
  // API «The Coffee Calle Otawa» (sic).
  gdl(518, 428, 'Calle Ottawa', 'Providencia'),
  gdl(513, 394, 'Namóra', 'Chapultepec Sur'),
  gdl(567, 475, 'Gran Plaza', 'Zapopan · Don Bosco Vallarta'),
  gdl(631, 542, 'Forum Tlaquepaque', 'Prados del Nilo'),
  // Lote 1, Ciudad de México: validadas con el 2 de noviembre (Polanco y Patio Universidad con 2 y 1 ¢ de redondeo).
  // Ubicación tomada de la dirección del CRM.
  conPortal(cdmx(519, 411, 'La Mexicana', 'Cuajimalpa · Santa Fe')),
  conPortal(cdmx(546, 453, 'Plaza Carso', 'Miguel Hidalgo · Ampliación Granada')),
  conPortal(cdmx(545, 432, 'Polanco', 'Av. Horacio')),
  // Roma Sur: sin tiendas en la cuenta del portal de Rappi (2026-11-03), queda solo con el POS.
  cdmx(469, 363, 'Roma Sur', 'Cuauhtémoc · Roma Sur'),
  conPortal(cdmx(670, 556, 'Reforma', 'Miguel Hidalgo · Lomas de Chapultepec')),
  conPortal(cdmx(460, 354, 'Pasaje Parián', 'Av. Álvaro Obregón')),
  conPortal(cdmx(626, 540, 'Patio Universidad', 'Benito Juárez · Xoco')),
  conPortal(cdmx(607, 472, 'Santa Fe', 'Vasco de Quiroga')),
  conPortal(cdmx(507, 402, 'Hamburgo', 'Cuauhtémoc · Juárez')),
  conPortal(cdmx(625, 539, 'Plaza Samara', 'Álvaro Obregón · Santa Fe')),
  // Lote 2, Ciudad de México y Toluca: validadas con el 2 de noviembre (Tecnológico con 1 ¢ de redondeo). Interlomas y
  // Satélite van en la zona metropolitana de la Ciudad de México. Tecnológico (Metepec) y Patio Toluca van en Toluca,
  // aunque el CRM las ponga en «Ciudad de México». Puerta Polanco cierra a distinta hora según el día (16, 17 o 20 h).
  conPortal(cdmx(642, 555, 'Puerta Polanco', 'Miguel Hidalgo · Polanco')),
  conPortal(cdmx(608, 473, 'Interlomas', 'Interlomas')),
  conPortal(cdmx(606, 478, 'Satélite', 'Ciudad Satélite')),
  conPortal(cdmx(506, 387, 'Portales Norte', 'Benito Juárez · Portales Norte')),
  conPortal(cdmx(550, 424, 'Río Nazas', 'Cuauhtémoc')),
  conPortal(cdmx(611, 490, 'Insurgentes', 'Benito Juárez · Del Valle')),
  conPortal(cdmx(549, 404, 'La del Valle', 'Benito Juárez · Del Valle')),
  conPortal(cdmx(643, 554, 'Patio Santa Fe', 'Álvaro Obregón · Santa Fe')),
  conPortal(toluca(610, 476, 'Tecnológico', 'Metepec · Plaza Tecnológico')),
  conPortal(toluca(646, 560, 'Patio Toluca', 'Toluca · Vértice')),
  // Lote 3, centro y Bajío: validadas con el 2 de noviembre (Los Arcos con 1 ¢ de redondeo).
  conPortal(toluca(520, 420, 'Galerías Metepec', 'Metepec · Galerías')),
  conPortal(toluca(743, 618, 'Townsquare', 'Metepec · La Providencia')),
  conPortal(delPos('Valle de Bravo')(463, 347, 'Avándaro', 'Avándaro')),
  conPortal(delPos('Pachuca')(616, 529, 'Colosio Pachuca', 'Punta Azul')),
  conPortal(delPos('Puebla')(761, 617, 'Centro Histórico Puebla', 'Centro Histórico')),
  conPortal(queretaro(509, 401, 'Los Arcos', 'Jardines de Querétaro')),
  conPortal(queretaro(734, 650, 'UpTown Juriquilla', 'Juriquilla')),
  conPortal(delPos('San Miguel de Allende')(466, 379, 'Canal 16', 'Centro')),
  conPortal(leon(614, 527, 'Torre Visu', 'Lomas del Campestre')),
  conPortal(delPos('Silao')(615, 525, 'Paseo MS', 'El Progreso')),
  // Lote 4, centro-norte y occidente: validadas con el 2 de noviembre (Centro con 1 ¢ de redondeo).
  conPortal(aguascalientes(551, 433, 'Colosio Aguascalientes', 'Blvd. Colosio')),
  conPortal(aguascalientes(674, 587, 'Garza Sada', 'Av. Garza Sada')),
  conPortal(delPos('Zacatecas')(593, 474, 'Zacatecas', 'Centro')),
  conPortal(sanLuis(718, 574, 'Trendy San Luis', 'Lomas del Tecnológico')),
  conPortal(sanLuis(763, 619, 'Covalia', 'Covalia')),
  // Tepatitlán: sin tienda en la cuenta del portal de Rappi (2026-11-15), queda solo con el POS.
  delPos('Tepatitlán')(508, 399, 'Tepatitlán', 'La Gloria'),
  conPortal(colima(721, 638, 'Constitución', 'Jardines Vista Hermosa')),
  conPortal(colima(553, 468, 'Colima', 'Av. Venustiano Carranza')),
  conPortal(vallarta(582, 505, 'Centro Puerto Vallarta', 'Centro')),
  conPortal(vallarta(478, 373, 'Versalles', 'Versalles')),
  // Lote 5, golfo, sur y norte: validadas con el 2 de noviembre (Ávila Camacho y Andamar con 1 ¢ de redondeo).
  // Andamar está en Boca del Río aunque el CRM diga «Córdoba». Aeropuerto Chiapas abre a las 4 h (aeropuerto).
  // Fluvial: sin tienda en la cuenta del portal de Rappi (2026-11-15), queda solo con el POS.
  vallarta(584, 504, 'Fluvial', 'Las Gaviotas'),
  conPortal(veracruz(705, 612, 'Ávila Camacho', 'Boca del Río · Costa de Oro')),
  conPortal(veracruz(590, 501, 'Andamar', 'Boca del Río · Andamar')),
  conPortal(delPos('Oaxaca')(645, 558, 'Oaxaca', 'Centro')),
  // Aeropuerto Chiapas: sin tienda en la cuenta del portal de Rappi (2026-11-15), queda solo con el POS.
  delPos('Tuxtla Gutiérrez')(781, 496, 'Aeropuerto Chiapas', 'Aeropuerto'),
  conPortal(durango(632, 547, 'Durango', 'Juan de la Barrera')),
  conPortal(
    delPos('Torreón', 'America/Monterrey')(558, 451, 'Distrito Independencia', 'Blvd. Independencia'),
  ),
  // UTC−7 fijo, como Cd. Juárez: el POS no cambió de horario el 1 de noviembre (3-nov: último pedido 16:47 a las 16:04
  // de Tijuana). En verano es la hora local.
  conPortal(delPos('Tijuana', 'Etc/GMT+7')(613, 482, 'Tijuana', 'Las Américas')),
  conPortal(delPos('Hermosillo', 'America/Hermosillo')(664, 561, 'Andenes Hermosillo', 'Santa Fe')),
  // Lote 6, sureste: validadas con el 2 de noviembre y el último pedido de hoy en su hora local (Puerto Cancún y Scala
  // Huayacan con 3 y 1 ¢ de redondeo). Tulum, Mayab y Hermosillo vendieron poco el 2-nov; sus otros días son normales.
  conPortal(cancun(552, 466, 'Puerto Cancún', 'Puerto Juárez')),
  conPortal(cancun(679, 593, 'Scala Huayacan', 'Av. Huayacán')),
  conPortal(cancun(644, 557, 'Malecón Cancún', 'Plaza Las Américas')),
  // Tulum: sin tienda en la cuenta del portal de Rappi (2026-11-15), queda solo con el POS.
  delPos('Tulum', 'America/Cancun')(462, 360, 'Tulum', 'Zona Hotelera'),
  // Mayab: sin tienda en la cuenta del portal de Rappi (2026-11-15), queda solo con el POS.
  merida(627, 538, 'Mayab', 'Cordemex'),
  conPortal(merida(601, 452, 'Calle 47', 'Centro')),
  conPortal(merida(655, 566, 'Arthouse Mérida', 'Altabrisa')),
  // Lote 7: en el CRM el número Jestor viene en el nombre («Plaza Cantabria - 632») y el campo está vacío; el número
  // del nombre es el lookerStoreId de la API. El Campanario: la API dice 438 y el CRM «El Campanario - 348» (dígitos
  // invertidos; ninguna otra sucursal de la API usa 348): se usa el de la API. Validadas con el 2 de noviembre (Plaza
  // Norte con 1 ¢ de redondeo). Plaza Cantabria es de Ciudad Juárez: UTC−6 fijo como 612 (3-nov: último pedido 18:00 a
  // las 17:10 de Juárez). Plaza Cumbres, de la ciudad de Chihuahua: su hora coincide con America/Chihuahua.
  conPortal(delPos('Ciudad Juárez', 'Etc/GMT+6')(717, 632, 'Plaza Cantabria', 'Plaza Cantabria')),
  conPortal(leon(733, 649, 'Plaza Norte', 'Jardines del Moral')),
  conPortal(queretaro(547, 438, 'El Campanario', 'Hacienda El Campanario')),
  conPortal(cdmx(754, 662, 'Tampico 33', 'Cuauhtémoc · Roma Norte')),
  conPortal(cdmx(719, 634, 'Nuevo León', 'Cuauhtémoc · Hipódromo')),
  conPortal(durango(715, 625, 'Durango Centro', 'Centro')),
  conPortal(vallarta(771, 675, 'Marina Vallarta', 'Marina Vallarta')),
  conPortal(cdmx(735, 651, 'Uruguay 20', 'Cuauhtémoc · Centro Histórico')),
  conPortal(delPos('Chihuahua', 'America/Chihuahua')(716, 629, 'Plaza Cumbres', 'Plaza Cumbres')),
  conPortal(cdmx(770, 676, 'Puente Churubusco', 'Coyoacán · Del Carmen')),
  // Lote 8 (2026-11-20): las 4 que Zoho ya cuenta y el portal no tenía (eran −$54,163 y −335 tickets contra Zoho el
  // 19-nov). Validadas con el 19 de noviembre (scripts/sucursales/validar-sucursal.ts): venta = suma por productos al
  // centavo y horario posible en su zona. Puerto Paraíso (Los Cabos): último pedido del 20-nov 10:31 a las 10:37 de
  // Mazatlán. San Felipe (Chihuahua): coincide con America/Chihuahua. Plaza Toscana (Querétaro) y Guadalupe (Zacatecas),
  // hora del centro. Rappi del portal en las 3 con tienda (migración 86, una tienda normal cada una, sin Turbo).
  // San Felipe: sin tienda en la cuenta del portal de Rappi el 2026-11-20; desde el 2026-12-03 con el portal (migración
  // 101, «The Coffee  San Felipe CUU» = MX1930499688, sin Turbo).
  conPortal(delPos('Zacatecas')(681, 594, 'Guadalupe Zacatecas', 'Guadalupe')),
  conPortal(queretaro(777, 680, 'Plaza Toscana', 'Plaza Toscana')),
  conPortal(delPos('Los Cabos', 'America/Mazatlan')(690, 602, 'Puerto Paraíso', 'Cabo San Lucas')),
  conPortal(delPos('Chihuahua', 'America/Chihuahua')(795, 702, 'San Felipe', 'San Felipe')),
  // Costera Acapulco (2026-11-26): primeros pedidos el 25 de noviembre. API 790 «The Coffee Costera Acapulco»,
  // lookerStoreId 698 = CRM «Costera Acapulco - 698» (el número viene en el nombre, como en el lote 7). Validada con el
  // 25 de noviembre: venta = suma por productos (0 ¢) y horario posible en hora del centro (Guerrero no cambia de hora).
  // Rappi del portal desde el 2026-12-03 (migración 100): su tienda «The Coffee - Costera Acapulco» (MX1930500864, sin
  // Turbo) ya aparece en la cuenta del portal; su historial se carga desde el 25 de noviembre.
  conPortal(delPos('Acapulco')(790, 698, 'Costera Acapulco', 'Magallanes')),
  // Altas de diciembre (2026-12-09): de las 10 sucursales con meta en Zoho y sin alta en el portal, solo estas 3 venden;
  // las otras 7 no tienen un solo pedido del 9-nov al 9-dic y se dan de alta cuando vendan. Validadas con el 8 de diciembre: venta = suma por productos (0 ¢) y horario posible en hora del
  // centro. San Juan de los Lagos y Vía San Ángel venden desde el 17-nov; Parque las Antenas desde el 1-dic (abre a las
  // 10). Entran solo con el POS: sin tiendas en el portal de Rappi todavía.
  // Rappi del portal en Vía San Ángel (MX1930494602, pedidos desde el 5-dic) y Parque las Antenas (MX1930505892, desde
  // el 10-dic), migración 127 (2026-12-14); sin Turbo. San Juan de los Lagos sigue sin tienda en el portal.
  delPos('San Juan de los Lagos')(778, 685, 'San Juan de los Lagos', 'San Juan de los Lagos'),
  conPortal(delPos('Puebla')(797, 708, 'Vía San Ángel Puebla', 'Atlixcáyotl')),
  conPortal(cdmx(800, 711, 'Parque las Antenas', 'Iztapalapa · La Esperanza')),
  // Plaza Sania GDL (2026-12-17): abre ese día; franquicia que NO es de las propias de Guadalajara (franquiciatario
  // Jorge Montelongo), así que el franquiciatario del grupo GDL no la recibe. lookerStoreId 722 = «The Coffee Plaza
  // Sania GDL» en la API y apertura 722 «Plaza Sania GDL» del sitio viejo (el nombre igual enlaza sus pedidos de la
  // Comercializadora; Zoho la llama igual). Sin tienda en el CRM todavía. Entra al Tablero Guadalajara (ciudad y
  // sucursales_ciudades, migración 131). Rappi del portal desde la migración 132 (2026-12-21): «The Coffee Sania»
  // (MX1930507040, sin Turbo), primer pedido el 19-dic.
  conPortal(delPos('Guadalajara')(808, 722, 'Plaza Sania GDL', 'Vallarta Poniente · Av. Vallarta')),
  // Aperturas del 17 y 18 de diciembre (2026-12-18, pedido de Carlos). Nombres como en el sitio viejo, que enlazan sus
  // pedidos de la Comercializadora (Sonata con `aperturaLegado`). Sin tienda en el CRM. Validadas con
  // validar-sucursal.ts: venta = suma por productos (0 ¢). Kauma y Romina abrieron con una inauguración por la tarde o
  // la noche del 17; por eso el validador avisa el horario.
  // Rappi del portal desde la migración 132 (2026-12-21; Rappi las ligó a nuestra cuenta ese día), sin Turbo.
  // - Kauma Cumbres MTY: «The Coffee Kauma Cumbres MTY» y apertura 719. 48 pedidos el 17-dic (de las 18 a las 21 h). Su
  //   pedido de prueba del 15-dic ($54) entra al historial con el corte de 8 días: se acepta (doc 15).
  //   Rappi: «The Coffee - Kauma Cumbres» (MX1930510938), sin pedidos al 21-dic.
  conPortal(delPos('Monterrey', 'America/Monterrey')(805, 719, 'Kauma Cumbres MTY', 'Cumbres')),
  // - Mercado Romina (Tabasco): «The Coffee Mercado Romina» y apertura 752. 43 pedidos el 17-dic (de las 20 a las 23 h);
  //   la inauguración siguió hasta la 1 h del 18 (esos pedidos cuentan en el 18).
  //   Rappi: «The Coffee Mercado Romina» (MX1930510865), primer pedido el 18-dic.
  conPortal(delPos('Villahermosa')(843, 752, 'Mercado Romina', 'Mercado Romina')),
  // - Sonata Puebla: «The Coffee Sonata» (lookerStoreId 715; el sitio viejo la tiene como apertura 714 «Sonata Puebla»
  //   y no hay apertura 715). Antes se llamaba «The Coffee Parque las Antenas» en la API (doc 02), igual que la 800.
  //   Arrancó el 18-dic.
  //   Rappi: «The Coffee Sonata» (MX1930508887), primer pedido el 20-dic.
  conPortal({ ...delPos('Puebla')(802, 715, 'Sonata Puebla', 'Lomas de Angelópolis · Sonata'), aperturaLegado: 714 }),
  // Paseo Tabasco (Villahermosa), abre el 22-dic-2026 (pedido de Carlos ese día): «The Coffee Paseo Tabasco» en la API
  // (lookerStoreId 733) y apertura 733 «Paseo Tabasco» del sitio viejo, que enlaza sus pedidos de la Comercializadora.
  // Es otra tienda que Mercado Romina (843). Sin tienda en el CRM. Rappi del portal desde la migración 139:
  // «The Coffee Paseo Tabasco» (MX1930511182, sin Turbo).
  conPortal(delPos('Villahermosa')(823, 733, 'Paseo Tabasco', 'Paseo Tabasco')),
  // Campestre Morelia, primera de Michoacán, abrió el 28-dic-2026 (pedido de Carlos ese día): «The Coffee Campestre
  // Morelia» en la API (lookerStoreId 727) y apertura 727 «Campestre Morelia» del sitio viejo, que enlaza sus pedidos de
  // la Comercializadora. Sin tienda en el CRM. Rappi del portal desde la migración 145 (2026-12-30): «The Coffee -
  // Campestre Morelia» (MX1930511712, sin Turbo).
  conPortal(delPos('Morelia')(814, 727, 'Campestre Morelia', 'Campestre')),
];

/**
 * Cómo se llama cada sucursal en el sitio viejo cuando su nombre es otro (cotejado con com_legado_aperturas el
 * 2026-12-22: mismo número de tienda, solo cambia el nombre). Ventura además tiene allá otro número: la 123.
 */
const LEGADO: Record<number, Pick<ConfigSucursal, 'nombreLegado' | 'aperturaLegado'>> = {
  384: { aperturaLegado: 123 },
  477: { nombreLegado: 'Ciudad Granja' },
  515: { nombreLegado: 'Chapultepec 67' },
  518: { nombreLegado: 'Ottawa' },
  547: { nombreLegado: 'Campanario' },
  558: { nombreLegado: 'Distrito' },
  582: { nombreLegado: 'Puerto Vallarta Centro' },
  601: { nombreLegado: 'Calle 47 Merida' },
  612: { nombreLegado: 'Ciudad Juarez' },
  625: { nombreLegado: 'Samara' },
  681: { nombreLegado: 'Guadalupe' },
  718: { nombreLegado: 'Trendy' },
  719: { nombreLegado: 'Nuevo Leon CDMX' },
  721: { nombreLegado: 'Constitución Colima' },
  735: { nombreLegado: 'Uruguay 20 CDMX' },
  743: { nombreLegado: 'Townsquare Metepec' },
  761: { nombreLegado: 'Puebla Centro Histórico' },
  770: { nombreLegado: 'Puente Churubusco CDMX' },
  795: { nombreLegado: 'San Felipe CUU' },
};

/**
 * Aperturas desde octubre de 2025, cuando empieza la venta diaria guardada (sucursales_resumen_dia): primer día con venta
 * normal en el POS (los pedidos de prueba no cuentan). Una sin fecha abrió antes y se compara siempre.
 */
const APERTURAS: Record<number, string> = {
  552: '2025-12-30',
  582: '2025-10-10',
  583: '2025-10-18',
  584: '2025-11-06',
  590: '2025-10-12',
  610: '2025-11-01',
  611: '2025-10-11',
  612: '2026-02-12',
  613: '2025-12-10',
  614: '2026-01-16',
  615: '2025-10-16',
  616: '2025-12-13',
  625: '2025-11-20',
  626: '2026-02-23',
  627: '2026-04-20',
  631: '2025-11-23',
  632: '2025-12-11',
  642: '2026-02-12',
  643: '2026-06-27',
  644: '2025-12-20',
  645: '2026-02-07',
  646: '2026-04-22',
  655: '2026-04-16',
  664: '2026-02-20',
  670: '2025-12-13',
  674: '2026-10-17',
  679: '2026-05-23',
  705: '2026-09-11',
  715: '2026-08-07',
  716: '2026-09-03',
  717: '2026-10-02',
  718: '2026-04-11',
  719: '2026-08-07',
  721: '2026-06-19',
  733: '2026-09-10',
  734: '2026-10-02',
  735: '2026-10-16',
  743: '2026-07-17',
  754: '2026-09-11',
  761: '2026-06-12',
  763: '2026-06-20',
  770: '2026-09-22',
  771: '2026-09-26',
  781: '2026-07-18',
  681: '2026-11-07',
  690: '2026-11-12',
  777: '2026-11-07',
  778: '2026-11-20',
  790: '2026-11-26',
  795: '2026-11-13',
  797: '2026-11-20',
  800: '2026-12-01',
  802: '2026-12-18',
  805: '2026-12-17',
  808: '2026-12-17',
  814: '2026-12-28',
  823: '2026-12-22',
  843: '2026-12-17',
};

export const sucursalesConfiguradas: ConfigSucursal[] = configuradas.map((c) => ({
  ...c,
  ...LEGADO[c.companyId],
  ...(APERTURAS[c.companyId] ? { apertura: APERTURAS[c.companyId] } : {}),
  ...(COORDENADAS[c.companyId] ? { coordenadas: COORDENADAS[c.companyId] } : {}),
}));

/** ¿Un periodo que empieza en `desde` sirve de base para comparar? No, si la sucursal aún no abría. */
export const abiertaDesde = (c: ConfigSucursal | null, desde: string) => !c?.apertura || desde >= c.apertura;

export const configDe = (companyId: number) =>
  sucursalesConfiguradas.find((s) => s.companyId === companyId) ?? null;

/** Versión del contrato y de la interpretación horaria; forma parte de las claves de caché. */
export const VERSION_DATOS = 'v1';
