import { Avatar } from "@/components/avatar";
import { DEFAULT_BANNER_IMAGE } from "@/lib/ui/banner";
import { DESKTOP_ASPECT, PHONE_ASPECT, cropToCss } from "@/lib/ui/crop";
import type { BannerDraft } from "./photo-editor";

/**
 * "Preview public profile": a copy of the top of the real athlete page (components and CSS classes
 * are the site's own: .photo-band, Avatar, the maroon stats panel). It shows what visitors will see
 * on a desktop or a phone, including edits that are not saved yet.
 */
export function ProfilePreview({
  mode,
  name,
  nicknames,
  hidden,
  avatarUrl,
  bannerDesktopUrl,
  bannerMobileUrl,
  draft,
}: {
  mode: "desktop" | "phone";
  name: string;
  nicknames: string[];
  hidden: boolean;
  avatarUrl: string | null;
  bannerDesktopUrl: string | null;
  bannerMobileUrl: string | null;
  /** A banner being cropped right now (not saved yet). Wins over the saved URLs. */
  draft: BannerDraft | null;
}) {
  const phone = mode === "phone";
  const aspect = phone ? PHONE_ASPECT : DESKTOP_ASPECT;

  // Which picture does the band show? Draft crop > saved crop for this size > the site's default banner.
  let bandStyle: React.CSSProperties;
  if (draft) {
    // A box roughly as wide as the preview: 340px on a phone, 640px on desktop.
    const boxWidth = phone ? 340 : 640;
    bandStyle = {
      backgroundImage: `url("${draft.src}")`,
      backgroundRepeat: "no-repeat",
      ...cropToCss(phone ? draft.phone : draft.desktop, draft.width, draft.height, aspect, boxWidth),
    };
  } else {
    const saved = phone ? (bannerMobileUrl ?? bannerDesktopUrl) : bannerDesktopUrl;
    bandStyle = { backgroundImage: `url('${saved ?? DEFAULT_BANNER_IMAGE}')`, backgroundSize: "cover", backgroundPosition: "center 22%" };
  }

  return (
    <div className="flex justify-center rounded-panel border border-dashed border-muted bg-bg p-4">
      <div className={phone ? "w-[375px] max-w-full rounded-[32px] border-8 border-black p-2.5" : "w-full"}>
        {hidden ? (
          <p className="rounded-panel bg-panel p-4 text-muted">
            <strong className="text-fg">Hidden.</strong> Visitors can&apos;t see this profile. Box scores show &ldquo;Athlete 1&rdquo; instead of the name.
          </p>
        ) : (
          <div className="grid gap-3.5">
            <header className="photo-band flex flex-col" style={{ ...bandStyle, aspectRatio: draft ? aspect : undefined, minHeight: draft ? undefined : 180 }}>
              <div className="mt-auto flex items-center gap-4 px-4 pt-9 pb-4 sm:px-5">
                <Avatar size={76} src={avatarUrl} className="shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-[clamp(1.5rem,5vw,2.25rem)] leading-[1.05] font-bold tracking-tight">{name || "Name"}</h3>
                  {nicknames.length > 0 ? <p className="mt-0.5 text-[0.8125rem] text-team-2">{nicknames.map((n) => `\u201C${n}\u201D`).join(" · ")}</p> : null}
                  <p className="mt-1 text-[0.9375rem] text-team-2">Games recorded this season</p>
                </div>
              </div>
            </header>
            <p className="rounded-panel bg-team p-4 text-center text-white">Season stats appear here, as on the live page.</p>
          </div>
        )}
      </div>
    </div>
  );
}
