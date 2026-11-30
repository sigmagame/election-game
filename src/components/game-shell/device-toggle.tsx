"use client";

/*
 * Switch styling:
 * From Uiverse.io by arghyaBiswasDev - https://uiverse.io/arghyaBiswasDev/shaggy-ape-11
 * MIT License, Copyright (c) arghyaBiswasDev (Arghya Biswas)
 */

import { useEffect, useState } from "react";

const DEVICE_KEY = "election-game-device";
type Device = "desktop" | "tablet";

// Same rule as the script in app/layout.tsx: touch screens up to 1400px wide are tablets.
function detectDevice(): Device {
  const touch =
    window.matchMedia("(pointer: coarse)").matches ||
    (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  return touch && Math.max(screen.width, screen.height) <= 1400 ? "tablet" : "desktop";
}

function readSaved(): Device | null {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    return saved === "tablet" || saved === "desktop" ? saved : null;
  } catch {
    return null;
  }
}

export function DeviceToggle() {
  const [device, setDevice] = useState<Device>("desktop");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the layout the page script already applied
    setDevice(document.documentElement.dataset.device === "tablet" ? "tablet" : "desktop");
    setSaved(readSaved() !== null);
  }, []);

  function apply(next: Device, remember: boolean) {
    document.documentElement.setAttribute("data-device", next);
    try {
      if (remember) localStorage.setItem(DEVICE_KEY, next);
      else localStorage.removeItem(DEVICE_KEY);
    } catch {
      /* The layout still switches for this visit if storage is blocked. */
    }
    setDevice(next);
    setSaved(remember);
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="min-w-[5.2rem] text-right text-xs font-semibold text-foreground" aria-live="polite">
        {device === "tablet" ? "Tablet mode" : "Desktop mode"}
      </span>
      <label className="relative inline-block h-[2em] w-[3.5em] cursor-pointer text-[11px] tablet:my-1.5">
        <input
          type="checkbox"
          role="switch"
          className="peer h-0 w-0 opacity-0"
          checked={device === "tablet"}
          onChange={(event) => apply(event.target.checked ? "tablet" : "desktop", true)}
          aria-label={device === "tablet" ? "Switch to desktop mode" : "Switch to tablet mode"}
        />
        <span className="absolute inset-0 rounded-[30px] border border-[#adb5bd] bg-white transition-all duration-[400ms] before:absolute before:bottom-[0.25em] before:left-[0.27em] before:h-[1.4em] before:w-[1.4em] before:rounded-[20px] before:bg-[#adb5bd] before:transition-all before:duration-[400ms] before:content-[''] peer-checked:border-[#007bff] peer-checked:bg-[#007bff] peer-checked:before:translate-x-[1.4em] peer-checked:before:bg-white peer-focus:shadow-[0_0_1px_#007bff]" />
      </label>
      {saved ? (
        <button
          type="button"
          onClick={() => apply(detectDevice(), false)}
          className="rounded-md px-1 text-[11px] font-medium text-brand underline underline-offset-4 tablet:min-h-11"
        >
          Auto
        </button>
      ) : null}
    </div>
  );
}
