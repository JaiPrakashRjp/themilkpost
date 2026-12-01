Pictures for the home-page banner go in this folder.

1. Copy your images here (JPG, PNG or WebP, landscape works best, around 1400 px wide is plenty).
2. List them in frontend/src/lib/hero.ts, for example:
     export const HERO_IMAGES = ["/hero/milking.webp", "/hero/farm.webp"];
   With more than one, the banner fades between them every six seconds.
3. With none listed, the banner shows the shop's own packets instead.
