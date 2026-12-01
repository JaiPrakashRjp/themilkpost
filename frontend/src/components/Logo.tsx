import type { Ref } from "react";
import { BRAND } from "@/lib/format";

const MARK = "/brand/the-milk-post-mark.png";
const MARK_BOLD = "/brand/the-milk-post-mark-bold.png"; // thicker strokes for small sizes

/**
 * The logo mark: a milk bottle with a letter on it and a paper plane leaving a trail.
 * The picture is used as a mask and filled with the current text colour, so one file is black on white
 * and white on black, and stays crisp at any size.
 */
export function LogoMark({ className = "h-9 w-9", markRef, bold = false }: {
  className?: string;
  markRef?: Ref<HTMLSpanElement>;
  bold?: boolean;
}) {
  const src = bold ? MARK_BOLD : MARK;
  return (
    <span
      ref={markRef}
      role="img"
      aria-label={BRAND}
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        WebkitMaskImage: `url(${src})`,
        maskImage: `url(${src})`,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

/** Mark and name side by side, for the headers. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark bold className="h-9 w-9 md:h-10 md:w-10" />
      <span className="whitespace-nowrap font-display text-[1.2rem] font-bold leading-none tracking-tight md:text-[1.45rem]">
        {BRAND}
      </span>
    </span>
  );
}
