import { StatValidationError } from "@/lib/errors";

/** Parses unknown submitted JSON into a plain object, or rejects it (DES-024 parse-don't-validate boundary). */
export function asStatRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new StatValidationError(
      "statFields",
      "Expected an object of stat values",
    );
  }
  return value as Record<string, unknown>;
}

/**
 * Validates a flat object of named non-negative-integer fields (the shape
 * shared by invasion, volleyball, diamond, and golf-strokes stats).
 * Missing fields default to 0; unknown fields are rejected (fail fast,
 * DES-027) rather than silently ignored.
 */
export function validateNumericFields(
  statFields: unknown,
  fieldNames: readonly string[],
): Record<string, number> {
  const obj = asStatRecord(statFields);
  for (const key of Object.keys(obj)) {
    if (!fieldNames.includes(key)) {
      throw new StatValidationError(key, `Unknown stat field "${key}"`);
    }
  }
  const result: Record<string, number> = {};
  for (const field of fieldNames) {
    result[field] = validateNonNegativeInt(obj, field, { optional: true });
  }
  return result;
}

export function validateNonNegativeInt(
  obj: Record<string, unknown>,
  field: string,
  options?: { optional?: boolean },
): number {
  const raw = obj[field];
  if (raw === undefined && options?.optional) {
    return 0;
  }
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
    throw new StatValidationError(
      field,
      `"${field}" must be a whole number, 0 or greater`,
    );
  }
  return raw;
}

export function validateInt(
  obj: Record<string, unknown>,
  field: string,
): number {
  const raw = obj[field];
  if (typeof raw !== "number" || !Number.isInteger(raw)) {
    throw new StatValidationError(field, `"${field}" must be a whole number`);
  }
  return raw;
}

export function validatePositiveNumber(
  obj: Record<string, unknown>,
  field: string,
): number {
  const raw = obj[field];
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    throw new StatValidationError(
      field,
      `"${field}" must be a positive number`,
    );
  }
  return raw;
}

export function validateOptionalPositiveInt(
  obj: Record<string, unknown>,
  field: string,
): number | undefined {
  const raw = obj[field];
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw <= 0) {
    throw new StatValidationError(
      field,
      `"${field}" must be a positive whole number`,
    );
  }
  return raw;
}

export function validateNonEmptyString(
  obj: Record<string, unknown>,
  field: string,
): string {
  const raw = obj[field];
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new StatValidationError(field, `"${field}" is required`);
  }
  return raw;
}

export function validateEnum<T extends string>(
  obj: Record<string, unknown>,
  field: string,
  allowed: readonly T[],
): T {
  const raw = obj[field];
  if (typeof raw !== "string" || !allowed.includes(raw as T)) {
    throw new StatValidationError(
      field,
      `"${field}" must be one of: ${allowed.join(", ")}`,
    );
  }
  return raw as T;
}

export function validateOptionalString(
  obj: Record<string, unknown>,
  field: string,
): string | undefined {
  const raw = obj[field];
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new StatValidationError(field, `"${field}" must be text`);
  }
  return raw;
}
