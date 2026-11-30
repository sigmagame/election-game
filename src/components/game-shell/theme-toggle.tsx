"use client";

/*
 * Switch styling:
 * From Uiverse.io by arghyaBiswasDev - https://uiverse.io/arghyaBiswasDev/shaggy-ape-11
 * MIT License, Copyright (c) arghyaBiswasDev (Arghya Biswas)
 */

import { useEffect, useState } from "react";

const THEME_KEY = "election-game-theme";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the theme the page script already applied
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function apply(next: boolean) {
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* The theme still switches for this visit if storage is blocked. */
    }
    setDark(next);
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="min-w-[4.6rem] text-right text-xs font-semibold text-foreground" aria-live="polite">
        {dark ? "Dark mode" : "Light mode"}
      </span>
      <label className="relative inline-block h-[2em] w-[3.5em] cursor-pointer text-[11px] tablet:my-1.5">
        <input
          type="checkbox"
          role="switch"
          className="peer h-0 w-0 opacity-0"
          checked={dark}
          onChange={(event) => apply(event.target.checked)}
          aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        />
        <span className="absolute inset-0 rounded-[30px] border border-[#adb5bd] bg-white transition-all duration-[400ms] before:absolute before:bottom-[0.25em] before:left-[0.27em] before:h-[1.4em] before:w-[1.4em] before:rounded-[20px] before:bg-[#adb5bd] before:transition-all before:duration-[400ms] before:content-[''] peer-checked:border-[#007bff] peer-checked:bg-[#007bff] peer-checked:before:translate-x-[1.4em] peer-checked:before:bg-white peer-focus:shadow-[0_0_1px_#007bff]" />
      </label>
    </div>
  );
}
