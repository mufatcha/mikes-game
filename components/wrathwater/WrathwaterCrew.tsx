"use client";

import { useEffect, useRef, useState } from "react";
import type { WrathwaterEngine } from "@/game/wrathwater/engine";
import { COAT_COLORS, EMBLEM_COLORS, EMBLEM_SHAPES, HAT_STYLES, RACES, SAIL_COLORS, drawEmblem, type Emblem } from "@/game/wrathwater/crew";

/**
 * Your crew: every sailor by name, with their race (and what it adds to your
 * ship), coat color and hat, which you can change, or let them go. And your
 * crew's emblem: its shape and colors, on your sails and flag.
 */
export default function WrathwaterCrew({ engine, onClose }: { engine: WrathwaterEngine; onClose: () => void }) {
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  const save = engine.sim.save;
  const you = RACES[save.race];
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl bg-gradient-to-b from-zinc-900 to-zinc-950 p-6 shadow-2xl ring-1 ring-white/15"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-3xl font-black uppercase tracking-wide">Your crew</h2>
        <p className="mt-1 text-sm text-zinc-400">
          You: <span className="font-semibold text-amber-300">{you.name}</span> ({you.you}). {save.mates.length} crewmate{save.mates.length === 1 ? "" : "s"}; each one&apos;s race
          adds to your ship.
        </p>

        <EmblemEditor engine={engine} emblem={save.emblem} onChange={refresh} />

        <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-red-300">Crewmates</h3>
        {save.mates.length === 0 && <p className="mt-2 text-sm text-zinc-500">No crew yet. Hire sailors at the Blackwater Cove tavern.</p>}
        <div className="mt-2 space-y-2">
          {save.mates.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/5 p-2 ring-1 ring-white/10">
              <span className="h-7 w-7 shrink-0 rounded-full ring-2 ring-white/20" style={{ background: RACES[m.race].skin }} title={RACES[m.race].name} />
              <input
                value={m.name}
                maxLength={24}
                onChange={(e) => {
                  engine.editMate(m.id, { name: e.target.value });
                  refresh();
                }}
                className="w-40 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-sm text-white outline-none focus:border-amber-400"
              />
              <span className="text-[11px] text-zinc-400">
                <span className="font-semibold text-zinc-200">{RACES[m.race].name}</span> · {RACES[m.race].crew}
              </span>
              <div className="ml-auto flex items-center gap-1">
                {COAT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title="Coat color"
                    onClick={() => {
                      engine.editMate(m.id, { coat: c });
                      refresh();
                    }}
                    className={`h-5 w-5 rounded-full ring-2 ${m.coat === c ? "ring-amber-300" : "ring-transparent"}`}
                    style={{ background: c }}
                  />
                ))}
                <select
                  value={m.hat}
                  onChange={(e) => {
                    engine.editMate(m.id, { hat: e.target.value as typeof m.hat });
                    refresh();
                  }}
                  className="ml-1 rounded-md border border-white/10 bg-black/40 px-1 py-1 text-xs text-zinc-200"
                >
                  {HAT_STYLES.map((h) => (
                    <option key={h} value={h}>
                      {h === "none" ? "no hat" : h}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    engine.dismissMate(m.id);
                    refresh();
                  }}
                  className="ml-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:text-red-300"
                >
                  Let go
                </button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={onClose} className="mt-5 w-full rounded-lg bg-red-800 px-4 py-2.5 font-semibold text-white hover:bg-red-700">
          Done
        </button>
      </div>
    </div>
  );
}

function EmblemEditor({ engine, emblem, onChange }: { engine: WrathwaterEngine; emblem: Emblem; onChange: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.fillStyle = emblem.bg;
    g.fillRect(0, 0, c.width, c.height);
    drawEmblem(g, c.width / 2, c.height / 2 - 6, c.height * 0.6, emblem.shape, emblem.fg);
  }, [emblem.bg, emblem.fg, emblem.shape]);
  const set = (e: Partial<Emblem>) => {
    engine.setEmblem(e);
    onChange();
  };
  return (
    <div className="mt-4 flex flex-wrap gap-4 rounded-lg bg-white/5 p-3 ring-1 ring-white/10">
      <canvas ref={ref} width={150} height={110} className="rounded-md ring-1 ring-white/20" />
      <div className="flex-1 space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-red-300">Your emblem (on your sails and flag)</p>
        <div className="flex flex-wrap gap-1">
          {EMBLEM_SHAPES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => set({ shape: s.id })}
              className={`rounded-md px-2 py-1 text-xs ${emblem.shape === s.id ? "bg-red-800 text-white" : "bg-white/10 text-zinc-300 hover:bg-white/20"}`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="w-14 text-[11px] text-zinc-400">Emblem</span>
          {EMBLEM_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => set({ fg: c })} className={`h-5 w-5 rounded-full ring-2 ${emblem.fg === c ? "ring-amber-300" : "ring-white/10"}`} style={{ background: c }} />
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="w-14 text-[11px] text-zinc-400">Sails</span>
          {SAIL_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => set({ bg: c })} className={`h-5 w-5 rounded-full ring-2 ${emblem.bg === c ? "ring-amber-300" : "ring-white/10"}`} style={{ background: c }} />
          ))}
        </div>
      </div>
    </div>
  );
}
