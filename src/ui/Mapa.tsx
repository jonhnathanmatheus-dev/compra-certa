import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Place, Store } from '../core/types';

export function Mapa({ home, stores, radiusKm, onPick }: { home: Place; stores: Store[]; radiusKm: number; onPick: (s: Store) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([home.lat, home.lon], 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current, g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const circle = L.circle([home.lat, home.lon], { radius: radiusKm * 1000, color: '#0f7b5f', weight: 1, fillOpacity: 0.05 }).addTo(g);
    L.circleMarker([home.lat, home.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#1d4ed8', fillOpacity: 1 }).bindTooltip('Você').addTo(g);
    for (const s of stores.filter((x) => x.kind === 'loja')) {
      L.circleMarker([s.lat, s.lon], { radius: 7, color: '#fff', weight: 2, fillColor: s.active ? '#0f7b5f' : '#9ca3af', fillOpacity: 1 })
        .bindTooltip(s.name).on('click', () => onPick(s)).addTo(g);
    }
    m.fitBounds(circle.getBounds(), { padding: [10, 10] });
  }, [home, stores, radiusKm, onPick]);

  return <div className="map" ref={el} />;
}
