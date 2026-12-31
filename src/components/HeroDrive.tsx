"use client";

import { useEffect, useRef, useState } from "react";
import { startDrive } from "@/lib/drive";
import { DICT, type Lang } from "@/i18n/dict";

/** Canvas behind the hero plus its readout. Must sit directly inside the hero section. */
export default function HeroDrive({ lang }: { lang: Lang }) {
  const t = DICT[lang].drive;
  const canvas = useRef<HTMLCanvasElement>(null);
  const mode = useRef<HTMLSpanElement>(null);
  const data = useRef<HTMLSpanElement>(null);
  const drive = useRef<ReturnType<typeof startDrive> | null>(null);
  const [parked, setParked] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const host = el?.parentElement;
    if (!el || !host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const html = document.documentElement;
    const idle = window.matchMedia("(hover: none)").matches ? t.idleTouch : t.idle;
    if (mode.current) mode.current.textContent = idle;
    const d = startDrive(host, el, {
      ready: () => html.classList.contains("site-on"),
      onState: (s) => {
        if (mode.current) mode.current.textContent = s.mode === "idle" ? idle : t[s.mode];
        if (data.current)
          data.current.textContent = `${String(s.kmh).padStart(3, "0")} km/h · ${s.g.toFixed(1)} g · ${
            s.steer < 0 ? "←" : s.steer > 0 ? "→" : "↑"
          } ${String(Math.abs(s.steer)).padStart(2, "0")}°`;
      },
    });
    drive.current = d;
    return () => d.stop();
  }, [t]);

  return (
    <>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
      <button
        type="button"
        aria-pressed={parked}
        aria-label={parked ? t.start : t.park}
        title={parked ? t.start : t.park}
        onClick={() => {
          drive.current?.setParked(!parked);
          setParked(!parked);
        }}
        className="drive-hud mono after-intro group absolute right-5 top-4 z-10 flex items-center gap-3 rounded-sm bg-bg/80 px-2 py-1 text-[11px] text-ink-3 transition hover:text-ink md:right-8"
      >
        <span ref={mode} className="text-signal">
          {t.idle}
        </span>
        <span ref={data} className="whitespace-pre tabular-nums">
          000 km/h · 0.0 g · ↑ 00°
        </span>
        <span aria-hidden="true" className="rounded-sm border border-line-2 px-1.5 py-0.5 group-hover:border-signal">
          {parked ? "D" : "P"}
        </span>
      </button>
    </>
  );
}
