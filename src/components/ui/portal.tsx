"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders its children straight into <body>. Pop-ups need this: a `glass` panel uses backdrop-filter, which turns
 * it into the containing block of any `position: fixed` child, so the pop-up would be placed inside that panel
 * instead of on the screen.
 */
export function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}
