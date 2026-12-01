"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_KEYS,
  KEY_ACTIONS,
  PRESETS,
  defaultSettings,
  keyName,
  loadSettings,
  saveSettings,
  type KeyAction,
  type Quality,
  type WwSettings,
} from "@/game/wrathwater/settings";

type Tab = "graphics" | "controls" | "sound" | "vr";

/**
 * Wrathwater's settings: graphics (a quality preset, or each option by
 * hand), controls (rebind any keyboard key, mouse sensitivity, invert look)
 * and sound. Changes apply straight away, and are kept in this browser.
 */
export default function WrathwaterSettings({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<WwSettings>(() => loadSettings());
  const [tab, setTab] = useState<Tab>("graphics");
  const [listening, setListening] = useState<{ action: KeyAction; slot: number } | null>(null);
  const [full, setFull] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const setFullScreen = (v: boolean) => {
    if (v) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };

  const update = (patch: Partial<WwSettings>) => {
    const next = { ...s, ...patch };
    setS(next);
    saveSettings(next);
  };

  // Waiting for a key: the next key pressed becomes the binding (Esc cancels, Backspace clears).
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === "Escape") {
        setListening(null);
        return;
      }
      const keys = { ...s.keys, [listening.action]: [...s.keys[listening.action]] };
      if (e.code === "Backspace" || e.code === "Delete") keys[listening.action].splice(listening.slot, 1);
      else keys[listening.action][listening.slot] = e.code;
      keys[listening.action] = keys[listening.action].filter(Boolean);
      const next = { ...s, keys };
      setS(next);
      saveSettings(next);
      setListening(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listening, s]);

  /** Another action (that you'd use in the same place) already on this key. */
  const clash = (a: KeyAction, code: string) => {
    const where = KEY_ACTIONS.find((x) => x.id === a)!.where;
    const other = KEY_ACTIONS.find(
      (x) => x.id !== a && s.keys[x.id].includes(code) && (x.where === "both" || where === "both" || x.where === where) && !sharedOnPurpose(a, x.id),
    );
    return other?.label ?? null;
  };

  const slider = (label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, on: (v: number) => void) => (
    <label className="flex items-center gap-3 py-1.5">
      <span className="w-40 shrink-0 text-sm text-zinc-300">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} className="flex-1 accent-red-600" />
      <span className="w-14 text-right font-mono text-xs text-zinc-400">{show(value)}</span>
    </label>
  );
  const toggle = (label: string, value: boolean, on: (v: boolean) => void, note?: string) => (
    <label className="flex items-center gap-3 py-1.5">
      <span className="w-40 shrink-0 text-sm text-zinc-300">{label}</span>
      <button
        type="button"
        onClick={() => on(!value)}
        className={`rounded-full px-3 py-1 text-xs font-bold ${value ? "bg-emerald-600 text-white" : "bg-white/10 text-zinc-400"}`}
      >
        {value ? "On" : "Off"}
      </button>
      {note && <span className="text-[11px] text-zinc-500">{note}</span>}
    </label>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl bg-gradient-to-b from-zinc-900 to-zinc-950 p-6 shadow-2xl ring-1 ring-white/15"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-3xl font-black uppercase tracking-wide">Settings</h2>
        <div className="mt-3 flex gap-2">
          {(["graphics", "controls", "sound", "vr"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-2 text-sm font-bold capitalize ${tab === t ? "bg-red-800 text-white" : "bg-white/5 text-zinc-300 hover:bg-white/10"}`}
            >
              {t === "vr" ? "VR" : t}
            </button>
          ))}
        </div>

        {tab === "graphics" && (
          <div className="mt-4">
            <p className="text-xs font-bold uppercase tracking-widest text-red-300">Quality</p>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {(Object.keys(PRESETS) as Quality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => update({ quality: q, ...PRESETS[q] })}
                  className={`rounded-lg py-2 text-sm font-bold capitalize ring-1 ${s.quality === q ? "bg-red-800 text-white ring-red-500" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"}`}
                >
                  {q}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">Low runs fastest on phones and older computers. High and Ultra add sun shadows; Ultra also draws sharper than your screen and sees farther.</p>
            <button
              type="button"
              onClick={() => update(s.realistic ? { realistic: false } : { realistic: true, shadows: true, bloom: true })}
              className={`mt-3 w-full rounded-lg p-3 text-left ring-1 ${s.realistic ? "bg-amber-900/50 ring-amber-400" : "bg-white/5 ring-white/10 hover:bg-white/10"}`}
            >
              <span className="flex items-center justify-between">
                <span className="font-bold text-white">Realistic graphics</span>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${s.realistic ? "bg-emerald-600 text-white" : "bg-white/10 text-zinc-400"}`}>{s.realistic ? "On" : "Off"}</span>
              </span>
              <span className="mt-1 block text-[11px] text-zinc-300">
                Wood grain, stone and weathering on everything, soft shadows in every corner (ambient occlusion), finer ripples and sun glitter on the
                water, the sharpest sun shadows, and a film-style colour grade. Needs a strong computer with a good graphics card.
              </span>
            </button>
            <div className="mt-3">
              {slider("Resolution", s.renderScale, 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ renderScale: v }))}
              {slider("View distance", s.viewDistance, 0.6, 1.4, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ viewDistance: v }))}
              {slider("Field of view", s.fov, 55, 100, 1, (v) => `${v}°`, (v) => update({ fov: v }))}
              {slider("Particles", s.particles, 0.2, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ particles: v }))}
              {toggle("Sun shadows", s.shadows, (v) => update({ shadows: v }), "Ships, people, buildings and trees cast shadows. Costs speed.")}
              {toggle("Bloom glow", s.bloom, (v) => update({ bloom: v }), "Lamps, fire and lightning glow.")}
              {toggle("Frame counter", s.showFps, (v) => update({ showFps: v }))}
              {toggle("Full screen", full, setFullScreen, "F11 works too. Esc leaves it.")}
            </div>
          </div>
        )}

        {tab === "controls" && (
          <div className="mt-4">
            {slider("Look sensitivity", s.sensitivity, 0.2, 3, 0.05, (v) => `${v.toFixed(2)}×`, (v) => update({ sensitivity: v }))}
            {toggle("Invert look up/down", s.invertY, (v) => update({ invertY: v }))}
            <div className="mt-3 flex items-baseline justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-red-300">Keyboard</p>
              <button type="button" onClick={() => update({ keys: structuredClone(DEFAULT_KEYS) })} className="text-xs text-zinc-400 hover:text-white">
                Reset keys
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Click a key to change it, then press the new key. Esc cancels; Backspace clears it. Esc (pause) and 1 to 0 (weapons) stay as they are.
            </p>
            <div className="mt-2 divide-y divide-white/5">
              {KEY_ACTIONS.map((a) => (
                <div key={a.id} className="flex items-center gap-2 py-1.5">
                  <span className="flex-1 text-sm text-zinc-300">
                    {a.label}
                    <span className="ml-1 text-[10px] uppercase text-zinc-600">{a.where === "both" ? "" : a.where === "foot" ? "ashore" : "at sea"}</span>
                  </span>
                  {(() => {
                    const other = s.keys[a.id].map((c) => clash(a.id, c)).find(Boolean);
                    return other ? <span className="text-[10px] text-red-300">same key as {other}</span> : null;
                  })()}
                  {[0, 1].map((slot) => {
                    const code = s.keys[a.id][slot];
                    const waiting = listening?.action === a.id && listening.slot === slot;
                    const other = code ? clash(a.id, code) : null;
                    return (
                      <button
                        key={slot}
                        type="button"
                        title={other ? `Also used for: ${other}` : undefined}
                        onClick={() => setListening({ action: a.id, slot: Math.min(slot, s.keys[a.id].length) })}
                        className={`w-28 rounded-md px-2 py-1 font-mono text-xs ring-1 ${
                          waiting ? "animate-pulse bg-amber-500 text-black ring-amber-300" : other ? "bg-red-950/60 text-red-200 ring-red-500/60" : "bg-white/5 text-zinc-200 ring-white/10 hover:bg-white/10"
                        }`}
                      >
                        {waiting ? "Press a key..." : code ? keyName(code) : "—"}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">Controllers, touch and VR keep their own layouts (see How to play).</p>
          </div>
        )}

        {tab === "vr" && (
          <div className="mt-4">
            <p className="text-xs font-bold uppercase tracking-widest text-red-300">Comfort</p>
            <label className="flex items-center gap-3 py-1.5">
              <span className="w-40 shrink-0 text-sm text-zinc-300">Turning</span>
              {(["snap", "smooth"] as const).map((v) => (
                <button key={v} type="button" onClick={() => update({ vrTurn: v })} className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${s.vrTurn === v ? "bg-red-800 text-white" : "bg-white/10 text-zinc-400"}`}>
                  {v}
                </button>
              ))}
              <span className="text-[11px] text-zinc-500">Right stick. Snap turns in steps (easier on your stomach).</span>
            </label>
            <label className="flex items-center gap-3 py-1.5">
              <span className="w-40 shrink-0 text-sm text-zinc-300">Moving</span>
              {(["smooth", "teleport"] as const).map((v) => (
                <button key={v} type="button" onClick={() => update({ vrMove: v })} className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${s.vrMove === v ? "bg-red-800 text-white" : "bg-white/10 text-zinc-400"}`}>
                  {v}
                </button>
              ))}
              <span className="text-[11px] text-zinc-500">Teleport: push the left stick forward to aim, let go to jump there.</span>
            </label>
            {toggle("Vignette when moving", s.vrVignette, (v) => update({ vrVignette: v }), "Darkens the edges of your view while you move or turn.")}
            {toggle("Deck rolls with the waves", s.vrRoll, (v) => update({ vrRoll: v }), "Feel the sea. Turn it off if it makes you queasy.")}
            <p className="mt-3 text-xs font-bold uppercase tracking-widest text-red-300">In VR</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[12px] text-zinc-400">
              <li>At the wheel: grab it with a grip and turn it; pull the sail levers; poke the cannon buttons. A leaves the wheel.</li>
              <li>On deck: walk with the left stick. Reach over a rail and pull the right trigger to fire that side&apos;s cannon by hand.</li>
              <li>Grab the rigging at the main mast with a grip and pull yourself up hand over hand to the crow&apos;s nest.</li>
              <li>Click the right stick for your spyglass (left hand): hold it up and look through it.</li>
              <li>Your map is on your left arm; reach over your shoulder and squeeze a grip for your backpack.</li>
            </ul>
          </div>
        )}

        {tab === "sound" && (
          <div className="mt-4">
            {slider("Everything", s.volume, 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ volume: v }))}
            {slider("Effects", s.sfx, 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ sfx: v }))}
            {slider("Music", s.music, 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ music: v }))}
            {slider("Sea and wind", s.ambience, 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => update({ ambience: v }))}
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => {
              const d = defaultSettings();
              setS(d);
              saveSettings(d);
            }}
            className="rounded-lg bg-white/5 px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/10"
          >
            Reset everything
          </button>
          <button type="button" onClick={onClose} className="flex-1 rounded-lg bg-red-800 px-4 py-2.5 font-semibold text-white hover:bg-red-700">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pairs that share a key by design: E uses things ashore and fires right at sea; Q fires left at sea and switches weapons ashore. */
function sharedOnPurpose(a: KeyAction, b: KeyAction) {
  const pairs = [
    ["interact", "fireStarboard"],
    ["firePort", "weaponNext"],
  ];
  return pairs.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}
