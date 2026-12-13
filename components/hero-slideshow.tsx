"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "framer-motion";

const DEFAULT_HERO_IMAGES = [
  "/images/hero/hero-1.webp",
  "/images/hero/hero-2.webp",
  "/images/hero/hero-3.webp",
  "/images/hero/hero-4.webp",
  "/images/hero/hero-5.webp",
  "/images/teams/track-boys-header.webp",
];

interface HeroSlideshowProps {
  images?: string[];
}

/**
 * Photo layer for the home hero band. Fills its (relatively positioned)
 * parent, sits under a light navy-to-berry overlay, and carries its own slide
 * dots. The band's text sits above it. Crossfades only; no reduced-motion
 * rotation.
 */
export function HeroSlideshow({ images }: HeroSlideshowProps) {
  const activeImages =
    images && images.length > 0 ? images : DEFAULT_HERO_IMAGES;
  const [index, setIndex] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (activeImages.length < 2 || prefersReducedMotion) {
      return;
    }
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % activeImages.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [activeImages.length, prefersReducedMotion]);

  const currentImage: string =
    activeImages[index] ?? activeImages[0] ?? DEFAULT_HERO_IMAGES[0] ?? "";

  return (
    <>
      <div className="absolute inset-0 -z-20 bg-navy" aria-hidden="true">
        <AnimatePresence mode="sync">
          <motion.div
            key={currentImage}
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
            <Image
              src={currentImage}
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 1000px"
              className="object-cover object-[center_22%]"
              priority
            />
          </motion.div>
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
      {activeImages.length > 1 && (
        <div className="absolute right-3 bottom-1 z-20 flex items-center">
          {activeImages.map((src, i) => (
            <button
              key={src}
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
