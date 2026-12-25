import type { MetadataRoute } from "next";
import { schoolConfig } from "@/config/school.config";

/** Home-screen install metadata: the logo is the app icon on phones. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${schoolConfig.name} Stats`,
    // Kept short ("Belmont Stats", 13 characters) so it fits under the
    // home-screen icon.
    short_name: `${schoolConfig.name} Stats`,
    // T1.15: shown on app-install screens, so it carries the disclaimer.
    description: `Unofficial stats for ${schoolConfig.name} varsity sports. ${schoolConfig.affiliationDisclaimer}`,
    start_url: "/",
    display: "standalone",
    background_color: "#0b1220",
    theme_color: "#28559b",
    icons: [
      { src: "/images/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/images/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
