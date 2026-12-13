import type { Gender, SportName } from "@/config/school.config";
import { getGenderBadgeClasses } from "@/lib/game/labels";

export { getGenderBadgeClasses };
export type SportIconBadgeSize = "sm" | "md" | "lg";

/** Icon-only sizes: no backing shape, just the glyph in its gender color. */
const SIZE_CLASSES: Record<SportIconBadgeSize, { box: string; icon: number }> = {
  sm: { box: "h-5 w-5", icon: 20 },
  md: { box: "h-6 w-6", icon: 24 },
  lg: { box: "h-9 w-9", icon: 32 },
};

const GENDER_ICON_COLOR: Record<Gender, string> = {
  boys: "text-[#3b82f6]",
  girls: "text-[#ec4899]",
};

function SportVectorGlyph({
  sport,
  size,
}: {
  sport: SportName;
  size: number;
}) {
  const shared = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (sport) {
    case "soccer":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="12 8.2 15.6 10.8 14.2 15 9.8 15 8.4 10.8" />
          <line x1="12" y1="3" x2="12" y2="8.2" />
          <line x1="20.5" y1="9.2" x2="15.6" y2="10.8" />
          <line x1="17.3" y1="19.2" x2="14.2" y2="15" />
          <line x1="6.7" y1="19.2" x2="9.8" y2="15" />
          <line x1="3.5" y1="9.2" x2="8.4" y2="10.8" />
        </svg>
      );
    case "field_hockey":
      return (
        <svg {...shared}>
          <path d="M16 4 8.5 17.5a2.6 2.6 0 0 1-4.5-2.6l.8-1.4" />
          <circle cx="17.5" cy="17.5" r="2.2" />
        </svg>
      );
    case "lacrosse":
      return (
        <svg {...shared}>
          <line x1="5" y1="19" x2="14" y2="10" />
          <path d="M14 10c1.2-3.5 3.6-5.8 6-6 .2 2.4-2.1 4.8-5.6 6Z" />
          <circle cx="8" cy="7" r="2" />
        </svg>
      );
    case "ice_hockey":
      return (
        <svg {...shared}>
          <path d="M5 4l9.5 13.5a2 2 0 0 0 1.6.9H20" />
          <path d="M19 4 9.5 17.5a2 2 0 0 1-1.6.9H4" />
          <ellipse cx="12" cy="19.5" rx="2.5" ry="1.2" />
        </svg>
      );
    case "volleyball":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 12c0-4.5 2.5-7.5 6-8.3" />
          <path d="M12 12c-3.9 2.2-5.2 5.9-4.1 8.6" />
          <path d="M12 12c3.9 2.2 7.7 1.4 9-1.1" />
          <path d="M6.4 5.1C8.3 7.5 9.8 9.7 12 12" />
        </svg>
      );
    case "baseball":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <path d="M6.2 6.8a8.5 8.5 0 0 1 0 10.4" />
          <path d="M17.8 6.8a8.5 8.5 0 0 0 0 10.4" />
        </svg>
      );
    case "softball":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <path d="M7.5 4.8c2.2 4.3 2.2 10.1 0 14.4" />
          <path d="M16.5 4.8c-2.2 4.3-2.2 10.1 0 14.4" />
          <circle cx="12" cy="12" r="1.2" />
        </svg>
      );
    case "cross_country":
      return (
        <svg {...shared}>
          <path d="m3 18 5.5-7 4 4.5 3.5-4.5L21 18H3Z" />
          <circle cx="17" cy="6" r="2" />
        </svg>
      );
    case "track":
      return (
        <svg {...shared}>
          <circle cx="12" cy="13" r="7" />
          <path d="M12 9v4l2.5 1.5" />
          <line x1="9.5" y1="3" x2="14.5" y2="3" />
          <line x1="12" y1="3" x2="12" y2="6" />
        </svg>
      );
    case "outdoor_track":
      return (
        <svg {...shared}>
          <rect x="3" y="7" width="18" height="10" rx="5" />
          <rect x="6.5" y="10" width="11" height="4" rx="2" />
        </svg>
      );
    case "tennis":
      return (
        <svg {...shared}>
          <ellipse
            cx="14"
            cy="9.5"
            rx="4.8"
            ry="6"
            transform="rotate(35 14 9.5)"
          />
          <line x1="10.2" y1="14.5" x2="5" y2="20" />
          <circle cx="6.5" cy="7" r="1.8" />
        </svg>
      );
    case "rugby":
      return (
        <svg {...shared}>
          <ellipse
            cx="12"
            cy="12"
            rx="9"
            ry="5.2"
            transform="rotate(-35 12 12)"
          />
          <line x1="9.5" y1="14.5" x2="14.5" y2="9.5" />
          <line x1="10" y1="11.5" x2="12.5" y2="14" />
          <line x1="11.5" y1="10" x2="14" y2="12.5" />
        </svg>
      );
    case "basketball":
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="12" y1="3" x2="12" y2="21" />
          <path d="M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8" />
          <path d="M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8" />
        </svg>
      );
  }
}

/**
 * Vector sport icon with no background: just the glyph, colored blue for boys
 * and pink for girls (zero emojis). Gender badge classes stay available from
 * `getGenderBadgeClasses` for places that still want a filled chip.
 */
export function SportIconBadge({
  sport,
  gender,
  size = "md",
  className = "",
  colored = true,
}: {
  sport: SportName;
  gender: Gender;
  size?: SportIconBadgeSize;
  className?: string;
  /** false: neutral icon (inherits the surrounding text color) for lists where the gender is shown elsewhere. */
  colored?: boolean;
}) {
  const dims = SIZE_CLASSES[size];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims.box} ${colored ? GENDER_ICON_COLOR[gender] : "text-muted"} ${className}`}
      data-gender={gender}
      data-sport={sport}
      aria-hidden="true"
    >
      <SportVectorGlyph sport={sport} size={dims.icon} />
    </span>
  );
}
