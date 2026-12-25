import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { schoolConfig } from "@/config/school.config";
import { TelemetryBeacon } from "@/components/telemetry-beacon";
import { AppToaster } from "@/components/app-toaster";
import "./globals.css";

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-hanken",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${schoolConfig.name} Stats`,
  // T1.15: the disclaimer rides along in Google results and link previews.
  description: `Schedules, box scores, and stats for ${schoolConfig.name} varsity sports. ${schoolConfig.affiliationDisclaimer}`,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#28559b" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1220" },
  ],
};

const THEME_SCRIPT = `
(function() {
  try {
    var stored = localStorage.getItem('theme');
    var isDark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={hanken.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <TelemetryBeacon />
        {children}
        <AppToaster />
      </body>
    </html>
  );
}
