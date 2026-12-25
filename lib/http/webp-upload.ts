import { assertWebp } from "@/lib/db/athlete-admin";
import { InvalidImageError } from "@/lib/errors";

/** Reads one uploaded file from a form, checks it really is a WebP, and returns its bytes. */
export async function readWebp(form: FormData, field: string): Promise<Buffer> {
  const file = form.get(field);
  if (!(file instanceof File)) throw new InvalidImageError("Choose a photo first");
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertWebp(bytes);
  return Buffer.from(bytes);
}
