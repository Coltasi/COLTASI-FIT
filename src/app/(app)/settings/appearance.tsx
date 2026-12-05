"use client";

import { useEffect, useState } from "react";

type Mode = "light" | "dark" | "auto";
type Coords = { lat: number; lng: number; src: "location" | "zone"; name: string | null } | null;
type Sun = { rise?: Date; set?: Date; always?: "light" | "dark" };
type W = Window & { __cfTheme?: () => void; __cfSun?: (lat: number, lng: number, d: Date) => Sun; __cfCoords?: () => Coords };

const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Settings > Appearance: Light, Dark, or Auto (follows sunrise and sunset where you are). Saved on this device. */
export function AppearanceSetting() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [info, setInfo] = useState<{ line: string; where: string; canLocate: boolean } | null>(null);
  const [locating, setLocating] = useState(false);

  const refresh = () => {
    const w = window as W;
    const c = w.__cfCoords?.() ?? null;
    if (!c || !w.__cfSun) { setInfo({ line: "Light from 07:00, dark from 19:00", where: "Turn on location so Auto can follow the sun", canLocate: true }); return; }
    const s = w.__cfSun(c.lat, c.lng, new Date());
    const line = s.always ? `${s.always === "dark" ? "Dark" : "Light"} all day today` : `Light from ${hhmm(s.rise!)}, dark from ${hhmm(s.set!)}`;
    const where = c.src === "location" ? "Based on where you are" : `Based on your time zone (${c.name})`;
    setInfo({ line, where, canLocate: c.src !== "location" });
  };

  useEffect(() => {
    // Read device-only settings after mount (the server can't see localStorage).
    const t = setTimeout(() => {
      let m: Mode = "auto";
      try { const v = localStorage.getItem("cf-theme"); if (v === "light" || v === "dark" || v === "auto") m = v; } catch {}
      setMode(m);
      refresh();
    }, 0);
    // If location is already allowed, quietly refresh it (e.g. after flying to a new city).
    navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((p) => { if (p.state === "granted") locate(true); }).catch(() => {});
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (m: Mode) => {
    setMode(m);
    try { localStorage.setItem("cf-theme", m); } catch {}
    (window as W).__cfTheme?.();
  };

  function locate(quiet = false) {
    if (!navigator.geolocation) return;
    if (!quiet) setLocating(true);
    navigator.geolocation.getCurrentPosition((p) => {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        // Rounded to about 1 km: enough for sunrise and sunset, and it never leaves the phone.
        localStorage.setItem("cf-geo", JSON.stringify({ lat: Math.round(p.coords.latitude * 100) / 100, lng: Math.round(p.coords.longitude * 100) / 100, tz }));
      } catch {}
      setLocating(false);
      (window as W).__cfTheme?.();
      refresh();
    }, () => setLocating(false), { enableHighAccuracy: false, maximumAge: 6 * 3600 * 1000, timeout: 15000 });
  }

  const opts: { k: Mode; l: string }[] = [{ k: "light", l: "Light" }, { k: "dark", l: "Dark" }, { k: "auto", l: "Auto" }];
  return (
    <div className="row" style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 12, padding: "14px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <p style={{ fontSize: 16, fontWeight: 600 }}>Theme</p>
        <div className="segc" role="group" aria-label="Theme" style={{ width: 228, gridTemplateColumns: "repeat(3, minmax(0,1fr))", borderRadius: 10, padding: 3, gap: 3 }}>
          {opts.map((o) => (
            <button key={o.k} type="button" aria-pressed={mode === o.k} className={mode === o.k ? "on" : ""} style={{ height: 32, fontSize: 15, borderRadius: 8 }}
              onClick={() => pick(o.k)}>{o.l}</button>
          ))}
        </div>
      </div>
      {mode === "auto" && info ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
          <div><p style={{ fontSize: 16, fontWeight: 600 }}>{info.line}</p><p className="cap">{info.where}</p></div>
          {info.canLocate ? <button type="button" className="pill" onClick={() => locate()} disabled={locating}>{locating ? "Finding…" : "Use my location"}</button> : null}
        </div>
      ) : null}
    </div>
  );
}
