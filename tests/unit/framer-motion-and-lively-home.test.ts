import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "../..");

describe("Hero slideshow and home page (StatMuse-style redesign)", () => {
  it("verifies framer-motion is installed in package.json dependencies", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(projectRoot, "package.json"), "utf-8"),
    );
    expect(pkg.dependencies).toHaveProperty("framer-motion");
    expect(pkg.version).toBe("1.3.0-alpha");
  });

  it("verifies HeroSlideshow uses AnimatePresence and motion from framer-motion", () => {
    const slideshowPath = path.join(
      projectRoot,
      "components/hero-slideshow.tsx",
    );
    const content = fs.readFileSync(slideshowPath, "utf-8");
    expect(content).toContain('import { AnimatePresence, motion } from "framer-motion"');
    expect(content).toContain("<AnimatePresence");
    expect(content).toContain("<motion.div");
    expect(content).toContain("initial={{ opacity: 0 }}");
    expect(content).toContain("animate={{ opacity: 1 }}");
    expect(content).toContain("exit={{ opacity: 0 }}");
    // Rotation stops for visitors who prefer reduced motion.
    expect(content).toContain("prefersReducedMotion");
  });

  it("removes the entrance-animation wrapper: no section or list stagger on the home page or About page", () => {
    expect(
      fs.existsSync(path.join(projectRoot, "components/motion-wrapper.tsx")),
    ).toBe(false);
    for (const rel of ["app/(public)/page.tsx", "app/(public)/about/page.tsx"]) {
      const content = fs.readFileSync(path.join(projectRoot, rel), "utf-8");
      expect(content).not.toContain("MotionSection");
      expect(content).not.toContain("MotionDiv");
    }
  });

  it("verifies home page composes the hero band, results rail, team links and schedule", () => {
    const homePath = path.join(projectRoot, "app/(public)/page.tsx");
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("<HeroSlideshow");
    expect(content).toContain("<RecentResultsStrip");
    expect(content).toContain("<UpcomingSchedule");
    expect(content).toContain("SEASON_TITLE[activeSeason]");
    expect(content).toContain("photo-band");
  });

  it("verifies RecentResultsStrip shows the winner bold and the loser muted, with no mono data labels", () => {
    const stripPath = path.join(
      projectRoot,
      "components/recent-results-strip.tsx",
    );
    const content = fs.readFileSync(stripPath, "utf-8");
    expect(content).toContain("usLost");
    expect(content).toContain("themLost");
    expect(content).toContain("text-muted");
    expect(content).not.toContain("font-mono");
  });

  it("verifies UpcomingSchedule renders upcoming events with clean sport labels and dates", () => {
    const schedulePath = path.join(
      projectRoot,
      "components/upcoming-schedule.tsx",
    );
    const content = fs.readFileSync(schedulePath, "utf-8");
    expect(content).toContain("Upcoming games");
    expect(content).toContain("No upcoming games on the schedule");
    expect(content).toContain("Game details");
  });

  describe("Humanizer Audit (SKILL.md Compliance)", () => {
    const filesToAudit = [
      path.join(projectRoot, "app/(public)/about/page.tsx"),
      path.join(projectRoot, "app/(public)/page.tsx"),
      path.join(projectRoot, "components/recent-results-strip.tsx"),
      path.join(projectRoot, "components/upcoming-schedule.tsx"),
      path.join(projectRoot, "components/hero-slideshow.tsx"),
    ];

    it("verifies user-facing copy contains no em dashes (—), en dashes (–), or double hyphens (--)", () => {
      for (const filePath of filesToAudit) {
        const content = fs.readFileSync(filePath, "utf-8");
        // Check for em dashes or en dashes outside comments/code
        // In JSX text, neither — nor – should be present
        expect(content).not.toContain("—");
        expect(content).not.toContain("–");
        expect(content).not.toContain(" -- ");
      }
    });

    it("verifies copy contains no AI robotic filler words or clichés", () => {
      const bannedWords = [
        "delve",
        "testament",
        "pivotal",
        "landscape",
        "beacon",
        "rich tapestry",
        "tapestry",
        "groundbreaking",
        "revolutionize",
        "nestled",
      ];
      for (const filePath of filesToAudit) {
        const content = fs.readFileSync(filePath, "utf-8").toLowerCase();
        for (const word of bannedWords) {
          expect(content).not.toContain(word);
        }
      }
    });

    it("verifies About page includes authentic student stats crew details and 1.3 alpha badge", () => {
      const aboutContent = [
        "app/(public)/about/page.tsx",
        // The default About text now lives here (the page reads it from the database, falling back to this).
        "lib/db/site-content.ts",
      ]
        .map((rel) => fs.readFileSync(path.join(projectRoot, rel), "utf-8"))
        .join("\n");
      expect(aboutContent).toContain("Release 1.3 alpha");
      expect(aboutContent).toContain("Student managers and volunteer crews");
      expect(aboutContent).toContain("MaxPreps and Athletic.net");
      expect(aboutContent).toContain("Community disclaimer");
      expect(aboutContent).toContain("Track and field distance marks and times round to two decimal places");
    });
  });
});
