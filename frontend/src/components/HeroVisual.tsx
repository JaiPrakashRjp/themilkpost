"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useEffect, useRef, useState } from "react";
import { HERO_IMAGES, HERO_PACKETS } from "@/lib/hero";
import { NO_PREF, REDUCE, motionOk } from "@/lib/motion";
import type { Product } from "@/lib/types";

/** The banner's picture: the images listed in lib/hero.ts, or a fan of this shop's real packets. */
export function HeroVisual({ products }: { products: Product[] }) {
  return HERO_IMAGES.length > 0 ? <Photos images={HERO_IMAGES} /> : <PacketFan products={products} />;
}

/** One image, or several that fade into each other every six seconds (paused for reduced motion). */
function Photos({ images }: { images: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (images.length < 2 || !motionOk()) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % images.length), 6000);
    return () => clearInterval(timer);
  }, [images.length]);

  return (
    <div className="absolute inset-3 overflow-hidden rounded-[22px] bg-white/5 md:inset-4">
      {images.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" loading={i === 0 ? "eager" : "lazy"}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
            i === index ? "opacity-100" : "opacity-0"}`} />
      ))}
    </div>
  );
}

/** Three real packets from the shop, fanned out on a white panel. They rise into place on arrival. */
function PacketFan({ products }: { products: Product[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // The listed packets first, then anything else with a picture. The pictures sit on white, so they are
  // blended into the white panel.
  const withPicture = products.filter((p) => p.image_url);
  const wanted = HERO_PACKETS.flatMap((name) => withPicture.filter((p) => p.name === name).slice(0, 1));
  const picks = [...wanted, ...withPicture.filter((p) => !wanted.includes(p))].slice(0, 3);
  const [left, centre, right] = [picks[1], picks[0], picks[2]];

  useGSAP(() => {
    const packs = gsap.utils.toArray<HTMLElement>("[data-pack]", ref.current);
    if (!packs.length) return;
    const mm = gsap.matchMedia();
    mm.add(NO_PREF, () => {
      gsap.from(packs, { y: 36, opacity: 0, duration: 0.7, ease: "expo.out", stagger: 0.1, delay: 0.25 });
    });
    mm.add(REDUCE, () => {
      gsap.from(packs, { opacity: 0, duration: 0.2, ease: "none" });
    });
    return () => mm.revert();
  }, { scope: ref });

  if (picks.length === 0) return null;

  const cls = "w-auto max-w-[34%] object-contain mix-blend-multiply";
  return (
    <div ref={ref} className="absolute inset-3 flex items-end justify-center overflow-hidden rounded-[22px] bg-white px-4 pb-5 pt-6 md:inset-4">
      {/* eslint-disable @next/next/no-img-element */}
      <div className="flex h-full w-full items-end justify-center">
        {left?.image_url && <img data-pack src={left.image_url} alt={`${left.brand} ${left.name}`}
          className={`${cls} -mr-5 origin-bottom -rotate-[9deg] md:-mr-8`} style={{ height: "78%" }} />}
        {centre?.image_url && <img data-pack src={centre.image_url} alt={`${centre.brand} ${centre.name}`}
          className={`${cls} relative z-10 origin-bottom`} style={{ height: "92%" }} />}
        {right?.image_url && <img data-pack src={right.image_url} alt={`${right.brand} ${right.name}`}
          className={`${cls} -ml-5 origin-bottom rotate-[9deg] md:-ml-8`} style={{ height: "78%" }} />}
      </div>
      {/* eslint-enable @next/next/no-img-element */}
    </div>
  );
}
