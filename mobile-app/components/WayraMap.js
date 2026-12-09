import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { isMapMessageSource, mapUrl } from './MapMessages';
import { useAuthTheme } from './AuthAppearance';

const attributionHosts = new Set(['openfreemap.org', 'www.openstreetmap.org', 'www.openmaptiles.org', 'maplibre.org']);
/** @type {typeof WebView<object>} */
const MapWebView = WebView;

/** @param {import('./MapMessages').MapProps} props */
export default function WayraMap(props) {
  const { dark } = useAuthTheme();
  const url = dark ? mapUrl + '?tema=oscuro' : mapUrl;
  return <MobileMap key={url} url={url} {...props} />;
}

/** @param {import('./MapMessages').MapProps & {url: string}} props */
function MobileMap({ data, onMessage, url }) {
  const webView = useRef(/** @type {WebView<object> | null} */ (null));
  const source = useMemo(() => ({ uri: url }), [url]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (ready) webView.current?.injectJavaScript('window.updateWayraMap(' + JSON.stringify(data) + '); true;');
  }, [data, ready]);

  /** @param {string} url */
  function openAttribution(url) {
    const host = /^https:\/\/([^/:?#]+)/.exec(url)?.[1];
    if (host && attributionHosts.has(host)) Linking.openURL(url).catch(() => {});
  }

  if (failed) return <View style={styles.error}><Text>No se pudo cargar el mapa. Revisa tu conexión.</Text></View>;
  return <MapWebView ref={webView} style={styles.map} source={source}
    sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
    onLoadStart={() => setReady(false)} onError={() => { setFailed(true); onMessage?.({ type: 'error' }); }}
    onHttpError={({ nativeEvent }) => {
      if (nativeEvent.url === url) { setFailed(true); onMessage?.({ type: 'error' }); }
    }}
    androidLayerType="hardware" overScrollMode="never"
    onOpenWindow={({ nativeEvent }) => openAttribution(nativeEvent.targetUrl)}
    onShouldStartLoadWithRequest={({ url: target }) => {
      if (target === url) return true;
      openAttribution(target);
      return false;
    }}
    onMessage={({ nativeEvent }) => {
      if (!isMapMessageSource(nativeEvent.url, url, Platform.OS === 'android')) return;
      let message;
      try { message = JSON.parse(nativeEvent.data); } catch { return; }
      if (message?.type === 'ready') setReady(true);
      if (message?.type === 'error') setFailed(true);
      if (message) onMessage?.(message);
    }} />;
}

const styles = StyleSheet.create({
  map: { flex: 1, backgroundColor: '#e7f0ea' },
  error: { flex: 1, backgroundColor: '#e7f0ea', alignItems: 'center', justifyContent: 'center', padding: 24 },
});
