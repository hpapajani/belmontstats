const SILHOUETTE =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><rect width="100" height="100" fill="%23E2E8F0"/><circle cx="50" cy="38" r="18" fill="%2364748B"/><path d="M50 62c-15 0-25 10-25 22h50c0-12-10-22-25-22z" fill="%2364748B"/></svg>';

/**
 * docs/v1/v1-design.md "Avatars/photos": missing-photo fallback is a flat gray
 * silhouette, never a broken image or empty box. Pass `src` (athlete.avatarUrl)
 * to show the uploaded photo; with no `src` it renders the silhouette.
 */
export function Avatar({
  size = 40,
  className = "",
  src,
}: {
  size?: number;
  className?: string;
  /** The athlete's uploaded photo URL. Missing or null falls back to the silhouette. */
  src?: string | null;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- inline data: URI SVG, not a next/image-optimizable asset
    <img
      src={src || SILHOUETTE}
      alt=""
      width={size}
      height={size}
      className={`rounded-full border-2 border-line object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
