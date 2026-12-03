"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Isolated client leaf for scroll-entry motion. Motivation: sequence.
 * Content arrives in reading order instead of all at once.
 * Section shells stay server components and just wrap their children in this.
 *
 * Plain IntersectionObserver + a CSS transition (see [data-reveal] in
 * globals.css) instead of motion/react: same effect, without shipping an
 * animation library in the landing's first-load JavaScript.
 */
export default function Reveal({
  children,
  delay = 0,
  y = 22,
  className,
  style,
}) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      data-reveal={shown ? "in" : ""}
      style={{ ...style, "--reveal-y": `${y}px`, "--reveal-delay": `${delay}s` }}
    >
      {children}
    </div>
  );
}
