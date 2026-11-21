"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { keyLabel } from "@/lib/settings";
import {
  DEFAULT_SETTINGS,
  PRESETS,
  RESERVED_KEYS,
  RESOLUTIONS,
  WW_ACTIONS,
  getWwSettings,
  keyClashes,
  resetWwKeys,
  resetWwSettings,
  saveWwSettings,
  setWwKey,
  subscribeWwSettings,
  type GraphicsPreset,
  type WwAction,
  type WwSettings,
} from "@/game/wrathwater/settings";

/** The current Wrathwater settings, kept in step with every change. */
export function useWwSettings(): WwSettings {
  return useSyncExternalStore(subscribeWwSettings, getWwSettings, () => DEFAULT_SETTINGS);
}

type Tab = "controls" | "graphics" | "sound";

/** Settings: key bindings, graphics and resolution, mouse, sound. Changes apply right away. */
export default function WrathwaterSettings({ onClose }: { onClose: () => void }) {
  const s = useWwSettings();
  const [tab, setTab] = useState<Tab>("controls");
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-3xl font-black uppercase tracking-wide">Settings</h2>
        <button type="button" onClick={onClose} className="text-sm text-zinc-400 hover:text-white">
          Done
        </button>
      </div>
      <div className="mt-3 flex gap-1 rounded-lg bg-white/5 p-1">
        {(
          [
            ["controls", "Controls"],
            ["graphics", "Graphics"],
            ["sound", "Sound"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 rounded-md py-1.5 text-sm font-semibold ${tab === id ? "bg-red-800 text-white" : "text-zinc-300 hover:bg-white/10"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "controls" && <Controls s={s} />}
      {tab === "graphics" && <Graphics s={s} />}
      {tab === "sound" && <Sound s={s} />}
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={() => resetWwSettings()}
          className="flex-1 rounded-lg border border-white/15 py-2.5 text-sm text-zinc-300 hover:text-white"
        >
          Reset everything
        </button>
        <button type="button" onClick={onClose} className="flex-[2] rounded-lg bg-red-800 py-2.5 font-bold uppercase tracking-widest text-white hover:bg-red-700">
          Done
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- controls

function Controls({ s }: { s: WwSettings }) {
  const [capturing, setCapturing] = useState<WwAction | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  // While waiting for a key, grab the next key press before the game or the page sees it.
  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === "Escape") {
        setCapturing(null);
        return;
      }
      if (RESERVED_KEYS.includes(e.code)) {
        setWarning(`${keyLabel(e.code)} can't be used: Escape opens the menu and the number keys pick weapons.`);
        return;
      }
      setWwKey(capturing, e.code);
      setWarning(null);
      setCapturing(null);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [capturing]);

  const groups = [...new Set(WW_ACTIONS.map((a) => a.group))];
  return (
    <section className="mt-4">
      <p className="text-xs text-zinc-400">
        Click a key, then press the new one (Escape cancels). Arrow keys always move too, Tab opens the inventory, and 1-0 pick weapons.
      </p>
      {warning && <p className="mt-2 text-xs text-amber-300">{warning}</p>}
      {groups.map((g) => (
        <div key={g} className="mt-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-red-300">{g}</h3>
          {WW_ACTIONS.filter((a) => a.group === g).map((a) => {
            const clashes = keyClashes(s.keys, a.id);
            const waiting = capturing === a.id;
            return (
              <div key={a.id} className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-1.5">
                <span className="text-sm">
                  {a.label}
                  {clashes.length > 0 && (
                    <span className="block text-[11px] text-amber-300">
                      Same key as: {clashes.map((c) => WW_ACTIONS.find((x) => x.id === c)!.label.split(" (")[0]).join(", ")}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWarning(null);
                    setCapturing(waiting ? null : a.id);
                  }}
                  className={`min-w-20 shrink-0 rounded-md px-3 py-1 font-mono text-sm font-bold ring-1 ${
                    waiting
                      ? "animate-pulse bg-amber-400 text-black ring-amber-300"
                      : clashes.length
                        ? "bg-amber-900/50 text-amber-200 ring-amber-500/60"
                        : "bg-black/40 text-white ring-white/15 hover:bg-white/10"
                  }`}
                >
                  {waiting ? "Press a key" : keyLabel(s.keys[a.id])}
                </button>
              </div>
            );
          })}
        </div>
      ))}
      <button type="button" onClick={() => resetWwKeys()} className="mt-3 text-xs text-zinc-400 underline hover:text-white">
        Reset keys to default
      </button>

      <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-red-300">Mouse</h3>
      <Slider
        label="Look speed"
        value={s.sensitivity}
        min={0.2}
        max={3}
        step={0.1}
        show={(v) => `${Math.round(v * 100)}%`}
        onChange={(sensitivity) => saveWwSettings({ sensitivity })}
      />
      <Toggle label="Invert up and down" value={s.invertY} onChange={(invertY) => saveWwSettings({ invertY })} />
    </section>
  );
}

// ---------------------------------------------------------------- graphics

function Graphics({ s }: { s: WwSettings }) {
  const preset = (Object.keys(PRESETS) as GraphicsPreset[]).find((p) => {
    const v = PRESETS[p];
    return v.resolution === s.resolution && v.bloom === s.bloom && v.antialias === s.antialias && v.viewDistance === s.viewDistance;
  });
  // Smoothing is set when the 3D view is created, so a change shows on the next voyage.
  const [aaAtStart] = useState(s.antialias);
  return (
    <section className="mt-4">
      <h3 className="text-xs font-bold uppercase tracking-widest text-red-300">Quality</h3>
      <div className="mt-1 grid grid-cols-4 gap-1">
        {(["low", "medium", "high"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => saveWwSettings(PRESETS[p])}
            className={`rounded-md py-2 text-sm font-semibold capitalize ring-1 ${preset === p ? "bg-red-800 text-white ring-red-500" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"}`}
          >
            {p}
          </button>
        ))}
        <span className={`rounded-md py-2 text-center text-sm ring-1 ${preset ? "text-zinc-500 ring-white/5" : "bg-white/10 font-semibold text-white ring-white/20"}`}>Custom</span>
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">Low runs best on older laptops and phones.</p>

      <h3 className="mt-4 text-xs font-bold uppercase tracking-widest text-red-300">Resolution</h3>
      <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">
        {RESOLUTIONS.map(([r, label]) => (
          <button
            key={r}
            type="button"
            onClick={() => saveWwSettings({ resolution: r })}
            className={`rounded-md px-2 py-2 text-xs font-semibold ring-1 ${s.resolution === r ? "bg-red-800 text-white ring-red-500" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">Lower resolution is blurrier but faster.</p>

      <h3 className="mt-4 text-xs font-bold uppercase tracking-widest text-red-300">Details</h3>
      <Toggle label="Glow (lanterns, fire and sun)" value={s.bloom} onChange={(bloom) => saveWwSettings({ bloom })} />
      <Toggle
        label="Smooth edges"
        note={s.antialias !== aaAtStart ? "Takes effect the next time you set sail" : undefined}
        value={s.antialias}
        onChange={(antialias) => saveWwSettings({ antialias })}
      />
      <Slider
        label="View distance"
        value={s.viewDistance}
        min={0.6}
        max={1.25}
        step={0.05}
        show={(v) => `${Math.round(v * 100)}%`}
        onChange={(viewDistance) => saveWwSettings({ viewDistance })}
      />
      <Slider label="Field of view" value={s.fov} min={45} max={100} step={1} show={(v) => `${v}°`} onChange={(fov) => saveWwSettings({ fov })} />
      <Toggle label="Show frames per second" value={s.showFps} onChange={(showFps) => saveWwSettings({ showFps })} />
      <FullscreenButton />
    </section>
  );
}

function FullscreenButton() {
  const isFull = useSyncExternalStore(
    (fn) => {
      document.addEventListener("fullscreenchange", fn);
      return () => document.removeEventListener("fullscreenchange", fn);
    },
    () => !!document.fullscreenElement,
    () => false,
  );
  if (typeof document !== "undefined" && !document.documentElement.requestFullscreen) return null;
  return (
    <button
      type="button"
      onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen().catch(() => {});
      }}
      className="mt-3 w-full rounded-lg bg-white/10 py-2 text-sm font-semibold hover:bg-white/20"
    >
      {isFull ? "Leave full screen" : "Full screen"}
    </button>
  );
}

// ---------------------------------------------------------------- sound

function Sound({ s }: { s: WwSettings }) {
  return (
    <section className="mt-4">
      <Slider label="Volume" value={s.volume} min={0} max={1} step={0.05} show={(v) => (v === 0 ? "Muted" : `${Math.round(v * 100)}%`)} onChange={(volume) => saveWwSettings({ volume })} />
    </section>
  );
}

// ---------------------------------------------------------------- bits

function Toggle({ label, note, value, onChange }: { label: string; note?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-1 flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
      <span className="text-sm">
        {label}
        {note && <span className="block text-[11px] text-amber-300">{note}</span>}
      </span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-red-700" />
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  show,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  show: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="mt-1 block rounded-lg bg-white/5 px-3 py-2">
      <span className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-mono text-zinc-300">{show(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-red-700"
      />
    </label>
  );
}
