/**
 * The photo layer of a team page's banner: the phone crop under 640px wide, the desktop crop from 640px up.
 * It fills its (position: relative) parent and sits UNDER the banner's blue-to-maroon overlay, like the
 * homepage slideshow. A plain <picture> is used (not next/image) because the files are already small cropped WebPs.
 */
export function TeamHeroImage({ desktop, mobile }: { desktop: string; mobile: string }) {
  return (
    <picture className="absolute inset-0 -z-20">
      <source media="(min-width: 640px)" srcSet={desktop} />
      <img src={mobile} alt="" fetchPriority="high" className="h-full w-full object-cover object-[center_22%]" />
    </picture>
  );
}
