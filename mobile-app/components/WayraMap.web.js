import React, { useEffect, useRef, useState } from 'react';
import { mapUrl } from './MapMessages';
import { useAuthTheme } from './AuthAppearance';

/** @param {import('./MapMessages').MapProps} props */
export default function WayraMap(props) {
  const { dark } = useAuthTheme();
  const url = dark ? mapUrl + '?tema=oscuro' : mapUrl;
  return <MapFrame key={url} url={url} {...props} />;
}

/** @param {import('./MapMessages').MapProps & {url: string}} props */
function MapFrame({ data, onMessage, url }) {
  const frame = useRef(/** @type {HTMLIFrameElement | null} */ (null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const origin = new URL(url, window.location.href).origin;

  useEffect(() => {
    if (ready || error) return;
    const timeout = setTimeout(() => {
      setError(true);
      onMessage?.({ type: 'error' });
    }, 15000);
    return () => clearTimeout(timeout);
  }, [ready, error, onMessage]);

  useEffect(() => {
    /** @param {MessageEvent} event */
    function receive(event) {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      const message = event.data?.wayraMap;
      if (!message) return;
      if (message.type === 'ready') { setReady(true); setError(false); }
      if (message.type === 'error') setError(true);
      onMessage?.(message);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [origin, onMessage]);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ wayraUpdate: data }, origin);
  }, [data, origin, ready]);

  return <div style={{ position: 'relative', flex: 1, background: '#e7f0ea' }}>
    <iframe ref={frame} src={url} title="Mapa interactivo de Cochabamba" style={{ display: 'block', border: 0, position: 'absolute', width: '100%', height: '100%' }} />
    {error && <p role="alert" style={{ position: 'absolute', top: '42%', left: '15%', right: '15%', padding: 12, textAlign: 'center', background: 'white', borderRadius: 10 }}>No se pudo cargar el mapa. Revisa tu conexión.</p>}
  </div>;
}
