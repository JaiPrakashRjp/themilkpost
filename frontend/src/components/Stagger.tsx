"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { createElement, useRef, type ReactNode } from "react";
import { NO_PREF, REDUCE } from "@/lib/motion";

type Props = {
  as?: "div" | "ul" | "section" | "ol";
  className?: string;
  children: ReactNode;
  y?: number;
  duration?: number;
  stagger?: number;
  delay?: number;
};

/**
 * Its direct children rise into place one after another when it first appears. It is for content that
 * mounts after the page loads (lists, grids), so there is no flash before the animation. Put a `key`
 * on it to replay when the content changes, for example when a category tab changes.
 * Frequent screens use a short version: 0.45s, a small rise, a tight stagger.
 */
export function Stagger({ as = "div", className, children, y = 14, duration = 0.45, stagger = 0.04, delay = 0 }: Props) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const kids = ref.current ? Array.from(ref.current.children) : [];
      if (!kids.length) return;
      const mm = gsap.matchMedia();
      mm.add(NO_PREF, () => {
        gsap.fromTo(kids, { y, opacity: 0 },
          { y: 0, opacity: 1, duration, stagger, delay, ease: "expo.out", clearProps: "transform,opacity" });
      });
      mm.add(REDUCE, () => {
        gsap.fromTo(kids, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "none", clearProps: "opacity" });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return createElement(as, { ref, className }, children);
}
