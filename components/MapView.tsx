"use client";
import { useEffect, useRef } from "react";
import type { Map as LeafletMap, GeoJSON as LeafletGeoJSON, Path } from "leaflet";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";

export type MapStyleInput = {
  /** Färg per områdeskod. Saknas koden visas området som "uppgift saknas". */
  fillByCode: Map<string, string>;
  missingColor: string;
  /** Områden som inte ingår i urvalet tonas ned. */
  visible: Set<string>;
  /** Områden som markeras med kontur, t.ex. utanförskapsområden. */
  outlined: Set<string>;
  selected: string | null;
};

type Props = MapStyleInput & {
  topology: unknown;
  /** Koder att zooma till när urvalet ändras. */
  fitCodes: string[];
  fitKey: string;
  onSelect: (code: string) => void;
  labelFor: (code: string) => string;
};

export default function MapView(props: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LeafletGeoJSON | null>(null);
  const latest = useRef(props);
  latest.current = props;

  // Skapa kartan en gång
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current || map.current) return;
      const m = L.map(el.current, { preferCanvas: true, zoomSnap: 0.25 }).setView([62.5, 16.5], 5);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, geometri: SCB',
      }).addTo(m);
      const topo = props.topology as Topology<{ regso: GeometryCollection<{ code: string }> }>;
      const fc = feature(topo, topo.objects.regso);
      const gj = L.geoJSON(fc as GeoJSON.FeatureCollection, {
        style: () => ({ weight: 0.4, color: "#6b7280", fillOpacity: 0.75 }),
        onEachFeature: (f, lyr) => {
          const code = (f.properties as { code: string }).code;
          lyr.on("click", () => latest.current.onSelect(code));
          lyr.bindTooltip(() => latest.current.labelFor(code), { sticky: true });
        },
      }).addTo(m);
      map.current = m;
      layer.current = gj;
      restyle();
      fit();
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function restyle() {
    const p = latest.current;
    layer.current?.eachLayer((lyr) => {
      const code = (lyr as unknown as { feature: GeoJSON.Feature }).feature.properties!.code as string;
      const inView = p.visible.has(code);
      const selected = p.selected === code;
      const outlined = p.outlined.has(code);
      (lyr as Path).setStyle({
        fillColor: p.fillByCode.get(code) ?? p.missingColor,
        fillOpacity: inView ? 0.8 : 0.15,
        color: selected ? "#111827" : outlined && inView ? "#b91c1c" : "#6b7280",
        weight: selected ? 3 : outlined && inView ? 2 : 0.4,
        dashArray: outlined && !selected ? "4 3" : undefined,
      });
      if (selected) (lyr as Path).bringToFront();
    });
  }

  function fit() {
    const p = latest.current;
    if (!layer.current || !map.current) return;
    const want = new Set(p.fitCodes);
    let bounds: import("leaflet").LatLngBounds | null = null;
    layer.current.eachLayer((lyr) => {
      const code = (lyr as unknown as { feature: GeoJSON.Feature }).feature.properties!.code as string;
      if (!want.has(code)) return;
      const b = (lyr as unknown as { getBounds: () => import("leaflet").LatLngBounds }).getBounds();
      bounds = bounds ? bounds.extend(b) : b;
    });
    if (bounds) map.current.fitBounds(bounds, { padding: [16, 16], maxZoom: 13 });
  }

  useEffect(restyle, [props.fillByCode, props.visible, props.outlined, props.selected, props.missingColor]);
  useEffect(fit, [props.fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="h-full w-full" role="region" aria-label="Karta över RegSO-områden" />;
}
