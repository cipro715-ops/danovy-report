const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){8,}\b/gi;
const PHONE = /(?:\+\d{1,3}[\s-]?)?(?:\d[\s-]?){6,}/g;

/**
 * Remove phones, e-mails and IBAN-like tokens from a free-text label.
 * Movement descriptions shown on the report are fixed labels; this is the
 * backstop for error messages that would otherwise quote the source text.
 */
export function maskIdentifiers(value: string): string {
  return value
    .replace(EMAIL, '***')
    .replace(IBAN, '***')
    .replace(PHONE, '***')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
