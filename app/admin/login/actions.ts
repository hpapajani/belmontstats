"use server";

import { redirect } from "next/navigation";
import { createAdminSession } from "@/lib/auth/admin-session";
import { adminLoginRule, assertNotRateLimited } from "@/lib/auth/rate-limit";
import { getClientIp } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, RateLimitedError } from "@/lib/errors";

export async function loginAction(
  _prevState: string | null,
  formData: FormData,
): Promise<string | null> {
  const secret = formData.get("secret");
  if (typeof secret !== "string" || secret.length === 0) {
    return "Enter the admin password";
  }

  const ip = await getClientIp();
  try {
    await assertNotRateLimited("admin-login", ip, adminLoginRule);
    await createAdminSession(secret);
  } catch (error) {
    if (error instanceof InvalidAdminSecretError) {
      return error.userMessage;
    }
    // Only claim "too many attempts" when that is really what happened.
    // Anything else (e.g. the database being down) gets a generic message.
    if (error instanceof RateLimitedError) {
      return "Too many attempts, try again in a few minutes";
    }
    return "Something went wrong, try again";
  }

  redirect("/admin/games");
}
