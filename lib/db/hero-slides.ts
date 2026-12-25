import { and, asc, eq, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { heroSlide } from "@/schema";
import { InvalidContentError, RecordNotFoundError } from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { deleteImages } from "@/lib/storage";

/**
 * Homepage carousel slides. `position` is the order (0 first). A slide you remove is only HIDDEN
 * first (active = false) so the 6-second Undo can bring it back; the admin list loads purge hidden
 * slides older than a couple of minutes and delete their photo files then.
 */

export const MAX_SLIDES = 12;
export const MAX_ALT_LENGTH = 200;
/** How long a removed slide waits before it is erased for good (longer than the 6-second Undo). */
const PURGE_AFTER_MS = 2 * 60 * 1000;

export interface SlideRow {
  id: string;
  desktopUrl: string;
  mobileUrl: string;
  altText: string;
  position: number;
}

const columns = {
  id: heroSlide.id,
  desktopUrl: heroSlide.desktopUrl,
  mobileUrl: heroSlide.mobileUrl,
  altText: heroSlide.altText,
  position: heroSlide.position,
};

/** Public homepage: the visible slides in order. */
export async function getActiveSlides(): Promise<SlideRow[]> {
  return db.select(columns).from(heroSlide).where(eq(heroSlide.active, true)).orderBy(asc(heroSlide.position), asc(heroSlide.createdAt));
}

function validateAlt(alt: string): string {
  const trimmed = alt.trim();
  if (trimmed.length > MAX_ALT_LENGTH) throw new InvalidContentError(`The photo description is too long (limit ${MAX_ALT_LENGTH} characters)`);
  return trimmed;
}

/** Deletes a slide's files unless another slide still uses the same file. */
async function deleteUnusedFiles(urls: string[]): Promise<void> {
  const unused: string[] = [];
  for (const url of new Set(urls)) {
    const [used] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(heroSlide)
      .where(or(eq(heroSlide.desktopUrl, url), eq(heroSlide.mobileUrl, url)));
    if (!used || used.n === 0) unused.push(url);
  }
  await deleteImages(unused).catch(() => undefined);
}

/** Admin list: first erases slides removed more than 2 minutes ago, then returns the visible ones. */
export async function getSlidesForAdmin(): Promise<SlideRow[]> {
  const cutoff = new Date(Date.now() - PURGE_AFTER_MS);
  const stale = await db
    .delete(heroSlide)
    .where(and(eq(heroSlide.active, false), lt(heroSlide.updatedAt, cutoff)))
    .returning({ d: heroSlide.desktopUrl, m: heroSlide.mobileUrl });
  if (stale.length > 0) await deleteUnusedFiles(stale.flatMap((s) => [s.d, s.m]));
  return getActiveSlides();
}

/** Rewrites positions as 0, 1, 2... in the current order, so moves and Undo never leave gaps or ties. */
async function renumber(): Promise<void> {
  const rows = await getActiveSlides();
  for (const [i, row] of rows.entries()) {
    if (row.position !== i) await db.update(heroSlide).set({ position: i }).where(eq(heroSlide.id, row.id));
  }
}

function refresh(): void {
  safeRevalidatePath("/");
}

export async function addSlide(input: { desktopUrl: string; mobileUrl: string; altText: string }): Promise<SlideRow> {
  const alt = validateAlt(input.altText);
  const existing = await getActiveSlides();
  if (existing.length >= MAX_SLIDES) throw new InvalidContentError(`The carousel is full (limit ${MAX_SLIDES} slides). Remove one first.`);
  const [row] = await db
    .insert(heroSlide)
    // One past the highest position in use (positions can have gaps after a removal, so the COUNT could collide).
    .values({ desktopUrl: input.desktopUrl, mobileUrl: input.mobileUrl, altText: alt, position: existing.length === 0 ? 0 : Math.max(...existing.map((r) => r.position)) + 1 })
    .returning(columns);
  refresh();
  return row!;
}

/** Swaps in new photos for an existing slide (keeps its place and description). */
export async function replaceSlideImages(id: string, urls: { desktopUrl: string; mobileUrl: string }): Promise<void> {
  const [before] = await db.select(columns).from(heroSlide).where(eq(heroSlide.id, id)).limit(1);
  if (!before) throw new RecordNotFoundError("Slide");
  await db.update(heroSlide).set({ ...urls, updatedAt: new Date() }).where(eq(heroSlide.id, id));
  await deleteUnusedFiles([before.desktopUrl, before.mobileUrl]);
  refresh();
}

export async function setSlideAlt(id: string, alt: string): Promise<void> {
  const value = validateAlt(alt);
  const rows = await db.update(heroSlide).set({ altText: value, updatedAt: new Date() }).where(eq(heroSlide.id, id)).returning({ id: heroSlide.id });
  if (rows.length === 0) throw new RecordNotFoundError("Slide");
  refresh();
}

/** Moves one slide a step earlier ("up") or later ("down") by swapping places with its neighbour. */
export async function moveSlide(id: string, direction: "up" | "down"): Promise<void> {
  await renumber();
  const rows = await getActiveSlides();
  const index = rows.findIndex((r) => r.id === id);
  if (index === -1) throw new RecordNotFoundError("Slide");
  const other = direction === "up" ? index - 1 : index + 1;
  if (other < 0 || other >= rows.length) return; // already first or last
  await db.update(heroSlide).set({ position: other }).where(eq(heroSlide.id, id));
  await db.update(heroSlide).set({ position: index }).where(eq(heroSlide.id, rows[other]!.id));
  refresh();
}

/** Hides a slide (the Undo window). Its files are erased later by getSlidesForAdmin or purgeSlide. */
export async function removeSlide(id: string): Promise<void> {
  // The slide keeps its position number while hidden (the others are NOT renumbered), so Undo can put it back exactly.
  const rows = await db.update(heroSlide).set({ active: false, updatedAt: new Date() }).where(and(eq(heroSlide.id, id), eq(heroSlide.active, true))).returning({ id: heroSlide.id });
  if (rows.length === 0) throw new RecordNotFoundError("Slide");
  refresh();
}

/** Undo: shows a hidden slide again, in its old place. */
export async function restoreSlide(id: string): Promise<void> {
  const [hidden] = await db.select({ position: heroSlide.position }).from(heroSlide).where(and(eq(heroSlide.id, id), eq(heroSlide.active, false))).limit(1);
  if (!hidden) throw new RecordNotFoundError("Slide");
  // Make room: every visible slide at or after its old place moves one step later, then it takes that place.
  await db.update(heroSlide).set({ position: sql`${heroSlide.position} + 1` }).where(and(eq(heroSlide.active, true), sql`${heroSlide.position} >= ${hidden.position}`));
  await db.update(heroSlide).set({ active: true, updatedAt: new Date() }).where(eq(heroSlide.id, id));
  await renumber(); // tidy the numbers back to 0, 1, 2...
  refresh();
}

/** Erases a hidden slide and its photo files now (called when the Undo window closes). */
export async function purgeSlide(id: string): Promise<void> {
  const rows = await db.delete(heroSlide).where(and(eq(heroSlide.id, id), eq(heroSlide.active, false))).returning({ d: heroSlide.desktopUrl, m: heroSlide.mobileUrl });
  if (rows.length > 0) await deleteUnusedFiles(rows.flatMap((r) => [r.d, r.m]));
}
