/** @typedef {import('../data/Routes').Point} Point */
/** @typedef {{id: string, point: Point, title: string, glyph?: string, kind?: string, action?: boolean}} MapMarker */
/** @typedef {{points: Point[], color: string, dashed?: boolean}} MapLine */
/** @typedef {{id: string, points: Point[]}} MapCamera */
/** @typedef {{id: string, segments: Point[][]}} MapWalk */
/** @typedef {{type: 'ready' | 'error'} | {type: 'marker', id: string} | {type: 'pick', point: Point} | {type: 'walk', id: string, meters: (number | null)[]}} MapMessage */
/** @typedef {{markers?: MapMarker[], lines?: MapLine[], camera?: MapCamera | null, picking?: boolean, walk?: MapWalk | null}} MapData */
/** @typedef {{data: MapData, onMessage?: (message: MapMessage) => void}} MapProps */

export const mapUrl = (process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '') ?? '') + '/wayra-map/';

/** @param {string} sourceUrl @param {string} expectedUrl @param {boolean} isAndroid */
export function isMapMessageSource(sourceUrl, expectedUrl, isAndroid) {
  if (sourceUrl === expectedUrl) return true;
  if (!isAndroid) return false;

  // AndroidX WebMessageListener entrega el origen, sin la ruta del documento.
  try {
    const { origin, protocol, port } = new URL(expectedUrl);
    const defaultPort = protocol === 'https:' ? '443' : '80';
    const webViewOrigin = port === defaultPort ? origin.slice(0, -port.length - 1) : origin;
    return Boolean(webViewOrigin) && (sourceUrl === webViewOrigin || sourceUrl === webViewOrigin + '/');
  } catch {
    return false;
  }
}
