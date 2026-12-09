import { apiRequest, byId } from './portal.js';

const loginPath = '/?continuar=solicitud-organizacion';
const draftKey = 'wayra-borrador-solicitud-organizacion';
const maxLines = 20;

const form = byId('solicitud-form');
const fields = byId('solicitud-campos');
const submit = byId('enviar-solicitud');
const addLine = byId('agregar-linea');
const lines = byId('lineas');
const sections = ['portal-inicio', 'portal-carga', 'portal-solicitud', 'portal-confirmacion'];
let accountId;

function showSection(current) {
  for (const id of sections) byId(id).hidden = id !== current;
}

function showMessage(id, message) {
  const element = byId(id);
  element.textContent = message;
  element.hidden = !message;
}

function updateLineControls() {
  const rows = [...lines.children];
  rows.forEach((row, index) => {
    const label = `Línea ${index + 1}`;
    const input = row.querySelector('input');
    const error = row.querySelector('.field-error');
    const remove = row.querySelector('button');
    input.id = `linea-${index + 1}`;
    error.id = `${input.id}-error`;
    input.setAttribute('aria-describedby', `lineas-ayuda ${error.id}`);
    row.querySelector('label').htmlFor = input.id;
    row.querySelector('label').textContent = label;
    remove.setAttribute('aria-label', `Quitar línea ${index + 1}`);
    remove.disabled = rows.length === 1;
  });
  addLine.disabled = rows.length >= maxLines;
  byId('lineas-contador').textContent = `${rows.length} de ${maxLines} líneas`;
}

function insertLine(value = '') {
  const row = byId('fila-linea').content.firstElementChild.cloneNode(true);
  const input = row.querySelector('input');
  input.value = value;
  lines.append(row);
  return input;
}

addLine.addEventListener('click', () => {
  const input = insertLine();
  updateLineControls();
  input.focus();
});

lines.addEventListener('click', event => {
  const remove = event.target.closest('.remove-line');
  if (!remove || lines.children.length === 1) return;
  const row = remove.closest('.line-row');
  const next = row.nextElementSibling ?? row.previousElementSibling;
  row.remove();
  updateLineControls();
  next.querySelector('input').focus();
});

function takeDraft() {
  try {
    const stored = sessionStorage.getItem(draftKey);
    sessionStorage.removeItem(draftKey);
    return stored ? JSON.parse(stored) : null;
  } catch { return null; }
}

function setFieldError(input, message) {
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  const error = byId(input.getAttribute('aria-describedby').split(' ').at(-1));
  error.textContent = message;
}

function clearErrors() {
  for (const input of form.querySelectorAll('[aria-invalid]')) setFieldError(input, '');
  byId('lineas-error').textContent = '';
  showMessage('solicitud-error', '');
}

form.addEventListener('input', ({ target }) => {
  if (target.hasAttribute('aria-invalid')) setFieldError(target, '');
});

function showValidationError({ campo, indice, error }) {
  const input = campo === 'lineas' ? lines.children[indice]?.querySelector('input') : form.elements.namedItem(campo);
  if (input) {
    setFieldError(input, error);
    input.focus();
  } else if (campo === 'lineas') {
    byId('lineas-error').textContent = error;
    lines.querySelector('input').focus();
  } else {
    showMessage('solicitud-error', error);
  }
}

async function loadForm() {
  showSection('portal-carga');
  showMessage('portal-estado', 'Verificando sesión…');
  byId('reintentar-sesion').hidden = true;
  try {
    const { response, data } = await apiRequest('sesion');
    if (response.status === 401) return window.location.replace(loginPath);
    if (!response.ok) throw new Error(data.error);

    accountId = data.cuenta.id;
    const draft = takeDraft();
    const saved = draft?.accountId === accountId ? draft.body : null;
    clearErrors();
    lines.replaceChildren();
    for (const value of saved?.lineas ?? ['']) insertLine(value);
    updateLineControls();
    byId('representante').textContent = data.cuenta.nombre;
    byId('nombre-organizacion').value = saved?.nombreOrganizacion ?? '';
    byId('correo-contacto').value = saved?.correoContacto ?? data.cuenta.correo;
    showMessage('borrador-aviso', saved ? 'Recuperamos los datos que estabas completando.' : '');
    showSection('portal-solicitud');
    byId('solicitud-titulo').focus();
  } catch {
    showMessage('portal-estado', 'No pudimos verificar tu sesión. Revisa la conexión y vuelve a intentarlo.');
    byId('reintentar-sesion').hidden = false;
    byId('reintentar-sesion').focus();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const entries = new FormData(form);
  const body = {
    nombreOrganizacion: entries.get('nombreOrganizacion'),
    correoContacto: entries.get('correoContacto'),
    lineas: entries.getAll('lineas'),
  };
  clearErrors();
  submit.disabled = fields.disabled = true;
  submit.textContent = byId('envio-estado').textContent = 'Enviando…';

  try {
    const { response, data } = await apiRequest('solicitudes-organizacion', { body, account: accountId });
    if (response.status === 401) {
      try {
        sessionStorage.setItem(draftKey, JSON.stringify({ accountId, body }));
      } catch {
        showMessage('solicitud-error', 'La sesión venció. Inicia sesión en otra pestaña con la misma cuenta y vuelve a enviar.');
        return;
      }
      return window.location.replace(`${loginPath}&sesionVencida=1`);
    }
    if (response.status === 409) {
      await loadForm();
      showMessage('borrador-aviso', 'Cambió la cuenta activa. Puedes completar una nueva solicitud.');
      return;
    }
    if (!response.ok) {
      fields.disabled = false;
      showValidationError(data);
      return;
    }
    form.reset();
    lines.replaceChildren();
    byId('numero-solicitud').textContent = data.id;
    showSection('portal-confirmacion');
    byId('confirmacion-titulo').focus();
  } catch {
    showMessage('solicitud-error', 'No pudimos confirmar el envío. Revisa la conexión y vuelve a intentarlo.');
  } finally {
    submit.disabled = fields.disabled = false;
    submit.textContent = 'Enviar solicitud';
    byId('envio-estado').textContent = '';
  }
});

byId('reintentar-sesion').addEventListener('click', loadForm);
if (new URLSearchParams(window.location.search).get('solicitar') === '1') {
  loadForm();
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
}
