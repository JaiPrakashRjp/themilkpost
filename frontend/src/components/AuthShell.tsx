"use client";

import { useRef, type ReactNode } from "react";
import { useReveal } from "@/lib/motion";
import { DrawnMark } from "./DrawnMark";
import { Logo } from "./Logo";

/**
 * Sign-in and register. Desktop: a black panel with the self-drawing logo beside the form.
 * Phone: the black panel on top and the form as a rounded sheet rising over it.
 * Everything marked "rv rv-hide" starts hidden in CSS and is raised into place by GSAP.
 */
export function AuthShell({ headline, blurb, eyebrow, title, subtitle, children, footer }: {
  headline: ReactNode;
  blurb: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useReveal(ref, ".rv", { y: 24, duration: 0.9, stagger: 0.07, delay: 0.25 });

  return (
    <main ref={ref} className="min-h-dvh bg-ink md:grid md:grid-cols-[1.05fr_1fr] md:bg-white">
      <aside className="bg-ink px-6 pb-16 pt-8 text-white md:flex md:flex-col md:justify-between md:px-14 md:py-12">
        <Logo />
        <div className="mt-8 md:mt-0">
          <DrawnMark className="h-28 w-28 md:h-52 md:w-52" delay={0.1} />
          <h2 className="rv rv-hide mt-6 max-w-md font-display text-[2.6rem] font-semibold leading-[1.03] tracking-tight md:text-6xl">
            {headline}
          </h2>
          <p className="rv rv-hide mt-4 max-w-sm text-base text-white/70">{blurb}</p>
        </div>
        <p className="rv rv-hide mt-8 hidden text-xs text-white/60 md:block">Fresh milk, from the milkman you already know.</p>
      </aside>

      <section className="relative -mt-8 rounded-t-sheet bg-white px-6 pb-12 pt-9 md:mt-0 md:grid md:place-items-center md:rounded-none md:px-14">
        <div className="mx-auto w-full max-w-sm">
          <span className="rv rv-hide block text-xs font-bold uppercase tracking-[0.14em] text-slate">{eyebrow}</span>
          <h1 className="rv rv-hide mt-2 font-display text-4xl font-semibold leading-tight tracking-tight">{title}</h1>
          <p className="rv rv-hide mt-1 text-sm text-slate">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer && <div className="rv rv-hide mt-6 text-center text-sm text-slate">{footer}</div>}
        </div>
      </section>
    </main>
  );
}
