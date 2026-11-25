const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const allowedFields = new Set(["kind", "name", "phone", "email", "address", "body"]);

// Validates text only; uploads, authorization and abuse protection need separate enforcement.
export function validateGroundContactText(input) {
  const errors = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: { form: "Invalid request." } };
  }
  if (Object.keys(input).some(key => !allowedFields.has(key))) {
    errors.form = "Unexpected request field.";
  }
  if (input.kind !== "message" && input.kind !== "quote") {
    errors.kind = "Select message or quote.";
  }
  const values = {};
  for (const [field, max] of [["name", 200], ["phone", 100], ["email", 254], ["body", 10000]]) {
    const raw = input[field];
    if (typeof raw !== "string" || raw.length > max || !raw.trim()) {
      errors[field] = `Enter ${field} using no more than ${max} characters.`;
    } else {
      values[field] = raw.trim();
    }
  }
  if (values.email && !emailPattern.test(values.email)) {
    errors.email = "Enter a valid email address.";
  }
  if (values.body && values.body.split(/\s+/).length > 250) {
    errors.body = "Enter no more than 250 words.";
  }
  if (input.kind === "quote") {
    if (typeof input.address !== "string" || input.address.length > 500 || !input.address.trim()) {
      errors.address = "Enter an address using no more than 500 characters.";
    } else {
      values.address = input.address.trim();
    }
  } else if (input.address !== undefined && input.address !== "") {
    errors.address = "Address is only accepted for a quote.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { kind: input.kind, ...values } };
}
