/**
 * Aviso al portal cuando se edita este Sheet de RH (docs/rh/03-CONEXION-SHEETS.md).
 * Se pega una vez en Extensiones → Apps Script de CADA libro, se cambia LIBRO y se corre «instalar».
 * No manda datos de personas: solo avisa «este libro cambió» y el portal lo vuelve a leer.
 */
const URL_AVISO = 'https://portal.thecoffeemexico.com/api/rh/refrescar';
const LIBRO = 'thecoffee'; // En el libro de Dodo: 'dodo'

/** Avisa al portal. Si llegan muchas ediciones seguidas, manda a lo más un aviso cada 5 segundos. */
function avisarPortal() {
  const cache = CacheService.getScriptCache();
  if (cache.get('rh-aviso')) return;
  cache.put('rh-aviso', '1', 5);
  const secreto = PropertiesService.getScriptProperties().getProperty('RH_REFRESCAR_SECRETO');
  if (!secreto) throw new Error('Falta la propiedad RH_REFRESCAR_SECRETO (Configuración del proyecto → Propiedades de la secuencia de comandos).');
  const r = UrlFetchApp.fetch(URL_AVISO, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + secreto },
    payload: JSON.stringify({ libro: LIBRO }),
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) console.warn('El portal respondió ' + r.getResponseCode() + ': ' + r.getContentText());
}

/** Correr UNA vez a mano: crea los disparadores «al editar» y «al cambiar» (filas nuevas o borradas). */
function instalar() {
  const ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'avisarPortal')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('avisarPortal').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('avisarPortal').forSpreadsheet(ss).onChange().create();
  avisarPortal();
}
