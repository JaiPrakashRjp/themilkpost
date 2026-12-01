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

/**
 * The name as a wordmark. A name written as capitals followed by lower case, like "MILKpost", is set with the
 * capitals heavy and the rest lighter; any other name is set plain.
 */
export function Wordmark({ className = "" }: { className?: string }) {
  const parts = BRAND.match(/^([A-Z]{2,})(.+)$/);
  return (
    <span className={`whitespace-nowrap font-display leading-none ${className}`}>
      {parts ? (
        <>
          <span className="font-extrabold tracking-[0.02em]">{parts[1]}</span>
          <span className="font-medium tracking-tight">{parts[2]}</span>
        </>
      ) : (
        <span className="font-bold tracking-tight">{BRAND}</span>
      )}
    </span>
  );
}

/** Mark and name side by side, for the headers. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark bold className="h-9 w-9 md:h-10 md:w-10" />
      <Wordmark className="text-[1.3rem] md:text-[1.6rem]" />
    </span>
  );
}
