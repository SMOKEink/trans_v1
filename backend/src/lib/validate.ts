import type { FieldErrors, z } from '@jotia/shared';
import { badRequest } from './errors';

// Checks `data` against a strict Zod schema from shared/ and returns the clean, typed value.
// Anything wrong (including unknown fields) → 400 VALIDATION_FAILED with one code per field.
//
// Used at the top of every route handler:
//   const input = validate(createListingSchema, req.body);
export function validate<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  const fields: FieldErrors = {};
  for (const issue of result.error.issues) {
    // Unknown fields: report each unknown key by name.
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[[...issue.path, key].join('.')] = 'UNKNOWN_FIELD';
      continue;
    }
    const path = issue.path.join('.') || '_';
    fields[path] ??= issue.message; // keep the first problem of each field
  }
  throw badRequest('VALIDATION_FAILED', fields);
}
