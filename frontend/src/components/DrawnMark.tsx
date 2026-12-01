"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { NO_PREF } from "@/lib/motion";
import { LogoMark } from "./Logo";

/**
 * The logo fills from the bottom like a bottle being filled (1.3s, power2.inOut).
 * The start state (empty) is set in CSS (.mark-draw) so the whole mark never flashes first.
 * With reduced motion on, it simply appears finished.
 */
export function DrawnMark({ className = "h-28 w-28", delay = 0 }: { className?: string; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(NO_PREF, () => {
        gsap.fromTo(el, { clipPath: "inset(100% 0% 0% 0%)" },
          { clipPath: "inset(0% 0% 0% 0%)", duration: 1.3, ease: "power2.inOut", delay });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return <LogoMark markRef={ref} className={`mark-draw ${className}`} />;
}
