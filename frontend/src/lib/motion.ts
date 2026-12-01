"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP);

export const REDUCE = "(prefers-reduced-motion: reduce)";
export const NO_PREF = "(prefers-reduced-motion: no-preference)";

/** True unless the person asked their device to reduce motion. Read at the moment an animation starts. */
export const motionOk = () => typeof window !== "undefined" && !window.matchMedia(REDUCE).matches;

type RevealOptions = { y?: number; duration?: number; stagger?: number; delay?: number };

/**
 * Raises the matching elements into place, like milk being poured: rise, fade, settle.
 * With reduced motion on, nothing moves; they only fade in for 0.2 seconds.
 * Elements that start hidden in CSS (class rv-hide) must be revealed here, so a missing target is harmless.
 */
export function useReveal(
  scope: RefObject<HTMLElement | null>,
  selector: string,
  { y = 24, duration = 0.9, stagger = 0.07, delay = 0 }: RevealOptions = {},
) {
  useGSAP(
    () => {
      const targets = gsap.utils.toArray<HTMLElement>(selector, scope.current);
      if (!targets.length) return;
      const mm = gsap.matchMedia();
      mm.add(NO_PREF, () => {
        gsap.fromTo(
          targets,
          { y, opacity: 0 },
          { y: 0, opacity: 1, duration, stagger, delay, ease: "expo.out", clearProps: "transform" },
        );
      });
      mm.add(REDUCE, () => {
        gsap.fromTo(targets, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "none" });
      });
      return () => mm.revert();
    },
    { scope },
  );
}
