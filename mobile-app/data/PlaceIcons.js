/** @type {{id: 'general' | 'casa' | 'estudios' | 'trabajo' | 'compras' | 'parque', label: string, glyph: string}[]} */
export const placeIcons = [
  { id: 'general', label: 'General', glyph: '📍' },
  { id: 'casa', label: 'Casa', glyph: '🏠' },
  { id: 'estudios', label: 'Estudios', glyph: '🏫' },
  { id: 'trabajo', label: 'Trabajo', glyph: '💼' },
  { id: 'compras', label: 'Compras', glyph: '🛒' },
  { id: 'parque', label: 'Parque', glyph: '🌳' },
];

const sampleIcons = new Map([['home', 'casa'], ['work', 'trabajo'], ['jorge', 'casa'], ['university', 'estudios']]);

/** @param {{id?: string, icon?: string}} [place] */
export function getPlaceIcon(place) {
  const id = place?.icon ?? sampleIcons.get(place?.id ?? '');
  return placeIcons.find((option) => option.id === id) ?? placeIcons[0];
}


/* Trazos compartidos por React Native, la web y el mapa embebido. */
export const iconPaths = {
  marca: 'M3 12h11a3 3 0 1 0-3-3M3 17h15a3 3 0 1 1-3 3M3 7h7a2.5 2.5 0 1 0-2.5-2.5',
  inicio: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10',
  rutas: 'M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15 M9 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  viajes: 'M6 4h12a3 3 0 0 1 3 3v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3Z M8 2v4m8-4v4M3 10h18',
  perfil: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2',
  qr: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M20 14h1m-1 3h1m-7 3h3m3 0h1',
  buscar: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z m-2 6 6 6',
  ubicacion: 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z M12 2v3m0 14v3M2 12h3m14 0h3',
  luna: 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z',
  sol: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  general: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  casa: 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10',
  estudios: 'M22 10v6M2 10l10-5 10 5-10 5z M6 12v5c0 2 2.7 3 6 3s6-1 6-3v-5',
  trabajo: 'M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2',
  compras: 'M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6 M10 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z M21 21a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  parque: 'M12 22v-7 M17 15H7l5-10 5 10z M15 10H9l3-6 3 6z',
  todos: 'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z M14 3h7v7h-7Z M3 14h7v7H3Z M14 14h7v7h-7Z',
  editar: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  cerrar: 'M6 6l12 12M18 6 6 18',
  mas: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  siguiente: 'm9 6 6 6-6 6',
  anterior: 'm15 6-6 6 6 6',
  arriba: 'm6 15 6-6 6 6',
  abajo: 'm6 9 6 6 6-6',
  flecha: 'M5 12h14m-7-7 7 7-7 7',
  volver: 'M19 12H5m7-7-7 7 7 7',
  externo: 'M14 3h7v7m0-7L11 13m8 0v7H4V5h7',
  intercambio: 'M7 16V4L3 8m4-4 4 4m6 0v12l4-4m-4 4-4-4',
  mapa: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4Z M8 2v16M16 6v16',
  favorito: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3L7 14.2l-5-4.9 6.9-1z',
  corazon: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z',
  telefono: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.76 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45l2.81.7A2 2 0 0 1 22 16.92Z',
  tarifa: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8Z M7 7h.01',
  pago: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M2 10h20',
  seguridad: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  accesibilidad: 'M14 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M5 10h14M12 10v10M9 20l3-5 3 5',
  informacion: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 11v6m0-10h.01',
  documento: 'M6 2h8l6 6v14H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M14 2v6h6m-12 5h8m-8 4h8',
  papelera: 'M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  edificio: 'M6 3h12a2 2 0 0 1 2 2v16H4V5a2 2 0 0 1 2-2Z M9 21v-4h6v4M8 7h2m4 0h2M8 12h2m4 0h2',
  confirmar: 'm5 12 4 4L19 6',
  salir: 'M10 17l5-5-5-5m5 5H2m12-9h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
  trufi: 'M3 16V9a2 2 0 0 1 2-2h9.2a2 2 0 0 1 1.7.9l2.8 4.6h2.3V16h-2M3 16h2m5 0h5M4 12h14M8 7v5m5-5v5 M9 17.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0Z M19 17.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0Z',
  caminar: 'M15.5 4a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0Z M4 11l4-1 3-3 3 1 2 4 4 1m-7-4-2 6 4 3v4m-4-7-2 4-5 3',
  ojo: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  ocultar: 'm3 3 18 18m-4-4c-1.5 1.2-3.1 2-5 2-6.5 0-10-7-10-7a17.8 17.8 0 0 1 5-5m4-2h1c6.5 0 10 7 10 7a19 19 0 0 1-2 3',
};

/** @typedef {keyof typeof iconPaths} IconName */

/** @param {string} glyph @returns {IconName} */
export function iconFromGlyph(glyph) {
  if (glyph === '✓') return 'confirmar';
  const option = placeIcons.find(item => item.glyph === glyph);
  return option?.id ?? 'general';
}

export const svgSprite = '<svg xmlns="http://www.w3.org/2000/svg">' + Object.entries(iconPaths)
  .map(([name, path]) => `<symbol id="${name}" viewBox="0 0 24 24"><path d="${path}"/></symbol>`).join('') + '</svg>';

/** @param {IconName} name @param {number} [size] */
export function webIcon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '/wayra-map/iconos.svg#' + name);
  svg.append(use);
  return svg;
}
