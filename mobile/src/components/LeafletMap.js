import React, { useRef, useEffect, useMemo, forwardRef, useImperativeHandle } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { MAP_BASE_LAYERS, MAP_SEAMARK_OVERLAY } from '../config/mapTiles';

/**
 * LeafletMap: Bản đồ OSM hoàn chỉnh dùng Leaflet.js bên trong WebView (CDN).
 *
 * Props:
 *  - initialRegion: { latitude, longitude, latitudeDelta, longitudeDelta }
 *  - markers: [{ id, lat, lng, type: 'me'|'fisherman'|'trader'|'virtual'|'demo', title }]
 *  - polyline: [{ latitude, longitude }]
 *  - onPress: () => void
 *  - style: ViewStyle
 *
 * Ref methods:
 *  - animateToRegion({ latitude, longitude, latitudeDelta })
 */
const LeafletMap = forwardRef(function LeafletMap(
  { initialRegion, markers = [], polyline = null, onPress, onMarkerPress, style },
  ref
) {
  const webviewRef = useRef(null);
  const pendingView = useRef(null);
  const ready = useRef(false);

  useImperativeHandle(ref, () => ({
    animateToRegion({ latitude, longitude, latitudeDelta }) {
      const zoom = latDeltaToZoom(latitudeDelta);
      const script = `window._map.setView(${JSON.stringify([latitude, longitude])}, ${zoom}); true;`;
      if (ready.current) webviewRef.current?.injectJavaScript(script);
      else pendingView.current = script;
    },
  }));

  const updateScript = `window._updateMap(${JSON.stringify(markers)}, ${JSON.stringify(polyline)}); true;`;
  useEffect(() => {
    if (ready.current) webviewRef.current?.injectJavaScript(updateScript);
  }, [updateScript]);

  const lat = initialRegion?.latitude ?? 10.324;
  const lng = initialRegion?.longitude ?? 107.124;
  const zoom = latDeltaToZoom(initialRegion?.latitudeDelta ?? 0.1);
  const source = useMemo(() => ({ html: buildHtml(lat, lng, zoom) }), [lat, lng, zoom]);

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webviewRef}
        source={source}
        onLoadStart={() => { ready.current = false; }}
        style={styles.webview}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="always"
        // Chặn WebView navigate ra ngoài khi bấm link attribution
        onShouldStartLoadWithRequest={(request) => {
          // Chỉ cho phép trang "about:blank" hoặc "data:" (trang HTML nội bộ)
          return request.url.startsWith('about:') || request.url.startsWith('data:');
        }}
        onMessage={(e) => {
          const msg = e.nativeEvent.data;
          if (msg === 'MAP_READY') {
            ready.current = true;
            if (pendingView.current) webviewRef.current?.injectJavaScript(pendingView.current);
            pendingView.current = null;
            webviewRef.current?.injectJavaScript(updateScript);
          }
          if (msg === 'MAP_PRESS' && onPress) onPress();
          if (msg.startsWith('MARKER_') && onMarkerPress) {
            onMarkerPress(msg.replace('MARKER_', ''));
          }
        }}
        scrollEnabled={false}
      />
    </View>
  );
});

export default LeafletMap;

function latDeltaToZoom(latDelta) {
  if (!latDelta || latDelta <= 0) return 12;
  return Math.min(19, Math.max(1, Math.round(Math.log2(360 / latDelta)) - 1));
}

// Nhúng JSON vào thẻ <script> an toàn: tránh chuỗi "</a>" / "</script>" trong attribution cắt ngang script.
function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function buildHtml(lat, lng, zoom) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" />
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<style>
  html, body, #map { width:100%; height:100%; margin:0; padding:0; overflow:hidden; }
  .map-pin { display:grid; place-items:center; }
  .dot { width:18px; height:18px; border-radius:50%; border:3px solid #fff;
         box-shadow:0 2px 6px #16344966; box-sizing:border-box; }
  .dot-me { width:20px; height:20px; background:#0369a1; box-shadow:0 0 0 5px #0284c730,0 1px 5px #12456966; }
  .dot-demo { background:#0ea5e9; }
  .dot-fisherman { background:#059669; }
  .dot-trader { background:#c25a06; }
  .dot-virtual { background:#e11d48; width:22px; height:22px; }
  .leaflet-control-attribution { font-size:10px; pointer-events:none; }
  .leaflet-control-layers { font-size:13px; }
</style>
</head>
<body>
<div id="map"></div>
<script>
var map = L.map('map', { zoomControl: true }).setView([${lat}, ${lng}], ${zoom});
window._map = map;

// Các lớp nền (Đường phố / Vệ tinh / Hải đồ) + lớp phủ ký hiệu hàng hải lấy từ
// config/mapTiles.js — thêm/đổi lớp chỉ cần sửa file đó. Nút chọn lớp ở góc trên bên phải.
var BASE_LAYERS = ${safeJson(MAP_BASE_LAYERS)};
var SEAMARK = ${safeJson(MAP_SEAMARK_OVERLAY)};
var baseMaps = {};
BASE_LAYERS.forEach(function(layer, index) {
  var group = L.layerGroup(layer.tiles.map(function(t) {
    return L.tileLayer(t.url, { maxZoom: t.maxZoom, maxNativeZoom: t.maxNativeZoom, attribution: t.attribution });
  }));
  baseMaps[layer.name] = group;
  if (index === 0) group.addTo(map);
});
var overlayMaps = {};
overlayMaps[SEAMARK.name] = L.tileLayer(SEAMARK.url, { maxZoom: SEAMARK.maxZoom, attribution: SEAMARK.attribution });
L.control.layers(baseMaps, overlayMaps, { position: 'topright', collapsed: true }).addTo(map);

map.on('click', function() {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('MAP_PRESS');
});

var _markers = new Map();
var _positions = [];
var _links = L.layerGroup().addTo(map);
var _polyline = null;

function makeIcon(type) {
  return L.divIcon({
    className: 'map-pin',
    html: '<div class="dot dot-' + type + '"></div>',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

// Tách biểu tượng theo pixel. Đường nét đứt nối về tọa độ gốc, không đổi dữ liệu GPS.
function renderMarkers() {
  var used = [];
  _links.clearLayers();
  _positions.forEach(function(m) {
    var origin = L.latLng(m.lat, m.lng);
    var anchor = map.latLngToLayerPoint(origin);
    var point = anchor;
    var attempt = 0;
    while (used.some(function(p) { return p.distanceTo(point) < 21; })) {
      var angle = Math.PI * ((1 + attempt % 6) / 3);
      var radius = 31 * (1 + Math.floor(attempt / 6));
      point = anchor.add([Math.cos(angle) * radius, Math.sin(angle) * radius]).round();
      attempt++;
    }
    used.push(point);
    var position = origin;
    if (point !== anchor) {
      position = map.layerPointToLatLng(point);
      L.polyline([origin, position], {
        color: '#475569', weight: 1.5, dashArray: '3 4', interactive: false
      }).addTo(_links);
    }
    var mk = _markers.get(m.id);
    if (!mk || mk.options.pinType !== m.type || mk.options.title !== m.title) {
      if (mk) mk.remove();
      var selectable = m.type === 'fisherman' || m.type === 'trader' || m.type === 'demo';
      mk = L.marker(position, {
        icon: makeIcon(m.type), pinType: m.type, title: m.title,
        interactive: selectable, keyboard: selectable
      }).addTo(map);
      var label = document.createElement('span');
      label.textContent = m.title;
      mk.bindTooltip(label);
      if (selectable) {
        mk.on('click', function() {
          if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('MARKER_' + m.id);
        });
      }
      _markers.set(m.id, mk);
    } else {
      mk.setLatLng(position);
    }
  });
}
map.on('zoomend', renderMarkers);

window._updateMap = function(markersArr, polylineArr) {
  // Ưu tiên vị trí của tôi. Giữ thứ tự theo ID khi API trả tàu theo thời gian GPS.
  var rank = { me: 0, virtual: 1, demo: 2, fisherman: 3, trader: 3 };
  _positions = markersArr.slice().sort(function(a, b) {
    return rank[a.type] - rank[b.type] || a.id.localeCompare(b.id);
  });
  var ids = new Set(_positions.map(function(m) { return m.id; }));
  _markers.forEach(function(mk, id) {
    if (!ids.has(id)) { mk.remove(); _markers.delete(id); }
  });
  renderMarkers();

  if (_polyline) { map.removeLayer(_polyline); _polyline = null; }
  if (polylineArr && polylineArr.length >= 2) {
    _polyline = L.polyline(
      polylineArr.map(function(p) { return [p.latitude, p.longitude]; }),
      { color: '#0ea5e9', weight: 3, dashArray: '8 6' }
    ).addTo(map);
  }
};
if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('MAP_READY');
</script>
</body>
</html>`;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  webview: { flex: 1, backgroundColor: '#e8f4f8' },
});
