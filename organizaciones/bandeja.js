import { apiRequest, byId } from './portal.js';

const admin = window.location.pathname.replace(/\/$/u, '').toLowerCase() === '/organizaciones/revision';
const params = new URLSearchParams(window.location.search);
const archived = params.get('vista') === 'revisadas';
const selected = admin ? params.get('folio') : null;
const reviewPath = '/organizaciones/revision';
const endpoint = 'solicitudes-organizacion';
const states = new Map([
  ['pendiente', 'Pendiente de revisión'], ['aprobada', 'Aprobada'],
  ['correccion', 'Corrección solicitada'], ['rechazada', 'Rechazada'],
]);
const dateFormat = new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz',
});

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

function showStatus(node, state) {
  node.textContent = states.get(state);
  node.dataset.state = state;
  return node;
}

async function request(path, options) {
  const { response, data } = await apiRequest(path, options);
  if (response.status === 401) {
    const destination = admin ? 'revision-organizacion' : 'mis-solicitudes-organizacion';
    window.location.replace(`/?continuar=${destination}`);
  }
  if (!response.ok) throw new Error(data.error, { cause: response.status });
  return data;
}

function renderList(requests) {
  const empty = byId('bandeja-vacia');
  empty.textContent = admin
    ? archived ? 'Aún no hay solicitudes revisadas.' : 'No hay solicitudes pendientes de revisión.'
    : 'Aún no enviaste solicitudes de alta.';
  empty.hidden = requests.length > 0;

  const list = byId('lista-solicitudes');
  for (const { id, nombreOrganizacion, creadaEn, estado = 'pendiente', detalle, organizacionId } of requests) {
    const item = element('li', '');
    const card = element(admin ? 'a' : 'article', '', 'request-entry');
    if (admin) {
      const query = new URLSearchParams({ folio: id });
      if (archived) query.set('vista', 'revisadas');
      card.href = `${reviewPath}?${query}`;
      if (id === selected) card.setAttribute('aria-current', 'page');
    }
    const heading = element('div', '', 'request-heading');
    heading.append(element(admin ? 'strong' : 'h2', nombreOrganizacion), showStatus(element('span', '', 'status-chip'), estado));
    card.append(heading, element('p', `Folio ${id} · ${dateFormat.format(new Date(creadaEn))}`, 'request-meta'));
    if (!admin && detalle) {
      const note = element('div', '', 'request-message');
      note.append(element('h3', 'Mensaje de Wayra'), element('p', detalle, 'review-note'));
      if (estado === 'correccion') {
        const correction = element('a', 'Enviar datos corregidos', 'inline-link');
        correction.href = '/organizaciones?solicitar=1';
        note.append(correction);
      }
      card.append(note);
    }
    if (!admin && organizacionId) {
      card.append(element('p', `Tu cuenta administra esta organización (ID ${organizacionId}).`, 'membership-note'));
    }
    item.append(card);
    list.append(item);
  }
}

function showActionError(failure, fallback) {
  const error = byId('revision-error');
  error.textContent = failure.cause ? failure.message : fallback;
  if (failure.cause === 409) {
    const reload = element('a', 'Volver a consultar');
    reload.href = window.location.href;
    error.append(' ', reload);
  }
  error.hidden = false;
}

function bindDecisionForm(accountId, id) {
  const form = byId('revision-form');
  const fields = byId('revision-campos');
  const submit = byId('guardar-revision');
  const decision = byId('decision');
  const note = byId('motivo');
  const error = byId('revision-error');
  decision.addEventListener('change', () => {
    note.required = ['correccion', 'rechazada'].includes(decision.value);
    byId('motivo-etiqueta').textContent = note.required ? 'Motivo (obligatorio)' : 'Motivo (opcional)';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (fields.disabled) return;
    const body = { decision: decision.value, detalle: note.value };
    fields.disabled = true;
    submit.textContent = 'Guardando…';
    error.hidden = true;
    try {
      await request(`${endpoint}/${id}/revisiones`, { body, account: accountId });
      window.location.replace(`${reviewPath}?vista=revisadas&folio=${encodeURIComponent(id)}`);
    } catch (failure) {
      if (failure.cause === 401) return;
      fields.disabled = false;
      submit.textContent = 'Registrar decisión';
      showActionError(failure, 'No pudimos confirmar la decisión. Vuelve a intentarlo.');
    }
  });
  form.hidden = false;
}

function renderActivation(accountId, { id, organizacionId }) {
  byId('habilitacion').hidden = false;
  const status = byId('habilitacion-estado');
  if (organizacionId) {
    status.textContent = `Solicitud vinculada a la organización ${organizacionId}.`;
    byId('habilitacion').classList.add('activation-complete');
    return;
  }

  status.textContent = 'El representante quedará habilitado para administrar esta organización con su cuenta de Wayra.';
  const button = byId('habilitar-organizacion');
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Habilitando…';
    byId('revision-error').hidden = true;
    try {
      await request(`${endpoint}/${id}/habilitacion`, { body: {}, account: accountId });
      window.location.reload();
    } catch (failure) {
      if (failure.cause === 401) return;
      button.disabled = false;
      button.textContent = 'Habilitar al representante';
      showActionError(failure, 'No pudimos confirmar la habilitación. Vuelve a intentarlo.');
    }
  });
}

function renderDetail({ cuentaId, solicitud }) {
  const title = byId('detalle-titulo');
  title.textContent = solicitud.nombreOrganizacion;
  showStatus(byId('detalle-estado'), solicitud.estado);
  byId('detalle-folio').textContent = `Folio ${solicitud.id} · ${dateFormat.format(new Date(solicitud.creadaEn))}`;
  const facts = [
    ['Representante', solicitud.representante], ['Correo de contacto', solicitud.correoContacto],
  ];
  if (solicitud.referenciaRepresentacion) facts.push(['Referencia de representación', solicitud.referenciaRepresentacion]);
  for (const [label, value] of facts) {
    byId('detalle-datos').append(element('dt', label), element('dd', value));
  }
  byId('detalle-lineas').append(...solicitud.lineas.map(line => element('li', line)));
  byId('historial-vacio').hidden = solicitud.revisiones.length > 0;
  for (const { decision, detalle, revisor, revisadaEn } of solicitud.revisiones) {
    const item = element('li', '');
    item.append(showStatus(element('strong', '', 'status-chip'), decision),
      element('p', `${revisor} · ${dateFormat.format(new Date(revisadaEn))}`, 'request-meta'));
    if (detalle) item.append(element('p', detalle, 'review-note'));
    byId('historial').append(item);
  }
  if (solicitud.estado === 'pendiente') bindDecisionForm(cuentaId, solicitud.id);
  if (solicitud.estado === 'aprobada') renderActivation(cuentaId, solicitud);
  byId('detalle-solicitud').hidden = false;
  title.focus();
}

async function load() {
  byId('bandeja').dataset.mode = admin ? 'admin' : 'applicant';
  const intro = byId('bandeja-intro');
  if (admin) {
    intro.textContent = 'Revisa los folios de alta y consulta las decisiones registradas por Wayra.';
  } else {
    byId('bandeja-titulo').textContent = 'Mis solicitudes';
    document.title = 'Mis solicitudes · Wayra';
    intro.textContent = 'Consulta el estado de tus solicitudes y los mensajes de Wayra.';
    byId('nueva-solicitud').hidden = false;
  }
  intro.hidden = false;
  try {
    const listEndpoint = admin ? `${endpoint}${archived ? '/revisadas' : ''}` : 'mis-solicitudes-organizacion';
    const { solicitudes } = await request(listEndpoint);
    if (admin) {
      byId('filtros').hidden = false;
      byId(archived ? 'revisadas' : 'pendientes').setAttribute('aria-current', 'page');
    }
    renderList(solicitudes);
    byId('bandeja').hidden = false;
    byId('sin-detalle').hidden = !admin || Boolean(selected) || solicitudes.length === 0;
    if (selected) renderDetail(await request(`${endpoint}/${encodeURIComponent(selected)}`));
    byId('bandeja-estado').hidden = true;
  } catch (error) {
    if (error.cause === 401) return;
    byId('bandeja-estado').classList.add('error');
    byId('bandeja-estado').textContent = error.cause ? error.message : 'No pudimos cargar las solicitudes. Vuelve a intentarlo.';
    byId('bandeja-reintentar').hidden = [400, 403, 404].includes(error.cause);
    if (error.cause === 403) byId('bandeja').hidden = true;
  }
}

load();
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});
