import React, { useState } from 'react';
import { Crosshair } from 'lucide-react';

export interface LatLng {
  lat: number | null;
  lng: number | null;
}

/** Reads "12.97, 77.59" or a Google Maps link. Returns null when there is no location in the text. */
export function parseLocation(text: string): { lat: number; lng: number } | null {
  const t = decodeURIComponent(text.trim().replace(/%(?![0-9a-f]{2})/gi, '%25'));
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  // In a Maps link, !3d…!4d… is the place itself; @… is only where the map was centred.
  const m = new RegExp(`!3d${num}!4d${num}`).exec(t) || new RegExp(`[?&](?:q|query|destination|ll)=${num},\\s*${num}`).exec(t) || new RegExp(`@${num},${num}`).exec(t) || new RegExp(`^${num}\\s*,\\s*${num}$`).exec(t);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device cannot share its location'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Allow location access for this site, then try again' : 'Could not find your location. Try again outdoors.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  });
}

export const LocationField: React.FC<{ value: LatLng; onChange: (v: LatLng) => void; hint?: string }> = ({ value, onChange, hint }) => {
  const [text, setText] = useState(value.lat !== null && value.lng !== null ? `${value.lat}, ${value.lng}` : '');
  const [msg, setMsg] = useState<string | null>(null);
  const read = (t: string) => {
    setText(t);
    const at = parseLocation(t);
    onChange(at || { lat: null, lng: null });
    setMsg(!t.trim() || at ? null : /maps\.app\.goo\.gl|goo\.gl/.test(t) ? 'Short links hide the location. Open it in Maps, then copy the numbers or the long link.' : 'Use numbers like 12.9716, 77.5946 or a Google Maps link');
  };
  return (
    <div>
      <label className="ws-label" htmlFor="map-location">Map location (optional)</label>
      <div className="flex gap-2">
        <input id="map-location" className="ws-input" value={text} onChange={(e) => read(e.target.value)} placeholder="12.9716, 77.5946 or a Google Maps link" aria-describedby="map-location-hint" />
        <button
          type="button"
          className="ws-btn"
          onClick={() => currentPosition().then((p) => read(`${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`)).catch((e: Error) => setMsg(e.message))}
        >
          <Crosshair size={14} /> I'm here
        </button>
      </div>
      <span id="map-location-hint" className={`block text-[11px] mt-1 ${msg ? 'text-[var(--red)]' : 'ws-faint'}`}>{msg || hint}</span>
    </div>
  );
};
