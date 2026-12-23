// Genera el flujo de n8n de los avisos por correo del Help Desk (docs/soporte/01-HELP-DESK.md).
// Uso: node scripts/n8n/generar-soporte.cjs  → escribe n8n/soporte-thecoffee.json.
// Sin secretos: credenciales solo por nombre («Portal Help Desk», Header Auth x-api-key = SOPORTE_API_KEY;
// «SMTP notificaciones», la cuenta Gmail de Auth). Se importa INACTIVO y se activa con OK de Carlos.
const fs = require('fs');

const PORTAL = 'https://portal.thecoffeemexico.com/thecoffee/api/soporte';
const REMITENTE = 'Help Desk <notificaciones@mx.thecoffee.jp>';
const credPortal = { httpHeaderAuth: { name: 'Portal Help Desk' } };
const credSmtp = { smtp: { name: 'SMTP notificaciones' } };
const A = "$('¿Hay avisos?').item.json";

let x = 0;
const pos = () => [(x += 260), 300];
const portal = (name, ruta, cuerpo) => ({
  name,
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: pos(),
  parameters: {
    method: 'POST',
    url: `${PORTAL}${ruta}`,
    authentication: 'genericCredentialType',
    genericAuthType: 'httpHeaderAuth',
    sendBody: !!cuerpo,
    ...(cuerpo ? { specifyBody: 'json', jsonBody: '={{ JSON.stringify(' + cuerpo + ') }}' } : {}),
    options: { timeout: 20000 },
  },
  credentials: credPortal,
});

const nodos = [
  {
    name: 'Cada minuto',
    type: 'n8n-nodes-base.scheduleTrigger',
    typeVersion: 1.2,
    position: pos(),
    parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } },
  },
  // El portal toma hasta 10 avisos (los marca «enviando») y los devuelve ya armados: cada uno es un item.
  portal('Pedir avisos', '/avisos', null),
  {
    name: '¿Hay avisos?',
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: pos(),
    parameters: {
      conditions: {
        options: { caseSensitive: true, typeValidation: 'loose' },
        combinator: 'and',
        conditions: [
          {
            leftValue: '={{ typeof $json.id === "string" && typeof $json.para === "string" }}',
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
      },
      options: {},
    },
  },
  {
    name: 'Mandar correo',
    type: 'n8n-nodes-base.emailSend',
    typeVersion: 2.1,
    position: pos(),
    parameters: {
      fromEmail: REMITENTE,
      toEmail: '={{ $json.para }}',
      subject: '={{ $json.asunto }}',
      emailFormat: 'both',
      text: '={{ $json.texto }}',
      html: '={{ $json.html }}',
      options: { appendAttribution: false },
    },
    credentials: credSmtp,
    onError: 'continueErrorOutput',
  },
  portal('Resultado enviado', '/avisos/resultado', `{ id: ${A}.id, ok: true }`),
  {
    // Deja un mensaje corto y sin datos sensibles: el portal lo muestra en Help Desk › Ajustes.
    name: 'Clasificar error',
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: pos(),
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: [
        'const e = $json.error;',
        "const msg = typeof e === 'string' ? e : (e && (e.message || e.description)) || 'Error de SMTP sin detalle';",
        "return { json: { id: $('¿Hay avisos?').item.json.id, error: String(msg).replace(/\\s+/g, ' ').slice(0, 300) } };",
      ].join('\n'),
    },
  },
  portal('Resultado fallido', '/avisos/resultado', '{ id: $json.id, ok: false, error: $json.error }'),
];

const conecta = (pares) => {
  const c = {};
  for (const [de, a, salida = 0] of pares) {
    c[de] = c[de] || { main: [] };
    while (c[de].main.length <= salida) c[de].main.push([]);
    c[de].main[salida].push({ node: a, type: 'main', index: 0 });
  }
  return c;
};

const flujo = {
  name: 'Help Desk → avisos por correo (The Coffee / Helper Holding)',
  nodes: nodos,
  connections: conecta([
    ['Cada minuto', 'Pedir avisos'],
    ['Pedir avisos', '¿Hay avisos?'],
    ['¿Hay avisos?', 'Mandar correo'],
    ['Mandar correo', 'Resultado enviado', 0],
    ['Mandar correo', 'Clasificar error', 1],
    ['Clasificar error', 'Resultado fallido'],
  ]),
  active: false,
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none' },
};

fs.mkdirSync('n8n', { recursive: true });
fs.writeFileSync('n8n/soporte-thecoffee.json', JSON.stringify(flujo, null, 2) + '\n');
console.log('n8n/soporte-thecoffee.json');
