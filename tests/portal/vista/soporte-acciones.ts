// Acciones del Help Desk en la vista de prueba: no escriben en ninguna base.
export async function crearTicket(_: FormData) {
  window.alert('Vista de prueba: el ticket no se guarda.');
}
export async function comentarTicket(_: FormData) {}
export async function cambiarTicket(_: FormData) {}
export async function guardarAjustes(_: FormData) {}
export async function reintentarAviso(_: FormData) {}
export async function contadorAyuda() {
  const p = new URLSearchParams(window.location.search);
  return p.has('externo') ? { pendientes: 1, urgente: false } : { pendientes: 3, urgente: true };
}
