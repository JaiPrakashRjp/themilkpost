// Pictures for the home-page banner. Put the image files in frontend/public/hero and list them here, e.g.
//
//   export const HERO_IMAGES = ["/hero/milking.webp", "/hero/farm.webp"];
//
// With more than one, the banner fades between them. With none, it shows the shop's own packets instead.
export const HERO_IMAGES: string[] = [];

// With no images above, the banner fans out three of the shop's own packets: the first is the centre one.
// Names that the shop does not sell are skipped, and the rest are filled from whatever has a picture.
export const HERO_PACKETS = ["Double Toned Milk", "Shubham Gold Milk", "Samrudhi Pasteurized Full Cream Milk"];
