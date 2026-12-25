"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "framer-motion";

/** One carousel slide: a wide desktop crop, a taller phone crop, and an optional description for screen readers. */
export interface HeroSlideItem {
  desktop: string;
  mobile: string;
  alt: string;
}

interface HeroSlideshowProps {
  slides: HeroSlideItem[];
}

/**
 * Photo layer for the home hero band. Fills its (relatively positioned)
 * parent, sits under a light navy-to-berry overlay, and carries its own slide
 * dots. The band's text sits above it. Crossfades only; rotation stops for
 * visitors who prefer reduced motion.
 *
 * Phones get each slide's phone crop (under 640px wide), everything else the desktop crop.
 * With NO slides, the band is a plain navy-to-maroon banner (design review Q. 6).
 */
export function HeroSlideshow({ slides }: HeroSlideshowProps) {
  const [index, setIndex] = useState(0);
  const prefersReducedMotion = useReducedMotion();
  const count = slides.length;

  useEffect(() => {
    if (count < 2 || prefersReducedMotion) {
      return;
    }
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, 5500);
    return () => clearInterval(timer);
  }, [count, prefersReducedMotion]);

  // If slides were removed while the page is open, never point past the end.
  const current = slides[index] ?? slides[0];

  return (
    <>
      {/* A described photo is read aloud; a photo with no description is decorative and hidden from screen readers. */}
      <div className="absolute inset-0 -z-20 bg-gradient-to-br from-navy to-maroon" aria-hidden={current?.alt ? undefined : true}>
        <AnimatePresence mode="sync">
          {current ? (
            <motion.div
              key={current.desktop + current.mobile}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 0.9, ease: "easeInOut" }
              }
              className="absolute inset-0"
            >
              <picture>
                <source media="(min-width: 640px)" srcSet={current.desktop} />
                <img
                  src={current.mobile}
                  alt={current.alt}
                  fetchPriority={index === 0 ? "high" : "auto"}
                  className="h-full w-full object-cover object-[center_22%]"
                />
              </picture>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <div
        className="absolute inset-0 -z-10 bg-gradient-to-t from-navy/60 via-navy/30 to-maroon/20 sm:bg-gradient-to-r sm:from-navy/55 sm:via-navy/30 sm:to-maroon/20"
        aria-hidden="true"
      />
      {/* soft shade behind the text block only, so bright photos stay readable without a heavy overall tint */}
      <div
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_70%_at_0%_100%,rgba(0,0,0,0.38),transparent)]"
        aria-hidden="true"
      />
      {count > 1 && (
        <div className="absolute right-3 bottom-1 z-20 flex items-center">
          {slides.map((slide, i) => (
            <button
              key={slide.desktop + slide.mobile + i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to slide ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              className="flex h-11 w-7 items-center justify-center"
            >
              <span
                className={`block h-1 rounded-sm transition-colors duration-150 ${
                  i === index ? "w-[18px] bg-white" : "w-[18px] bg-white/40 hover:bg-white/70"
                }`}
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
