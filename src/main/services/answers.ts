export interface Choice {
  value: string;
  text: string;
  hint?: { text: string } | { html: string };
}

export interface FieldError {
  name: string;
  text: string;
}

export interface SummaryRow {
  key: string;
  value: string;
}

// Only strings count: String() on an object gives "[object Object]", which passes validation.
export function toAnswerText(body: Record<string, unknown> | undefined, name: string): string {
  const value = body?.[name];
  return typeof value === 'string' ? value.trim() : '';
}

// Browsers post a string for one ticked box and an array for several.
export function toAnswerList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return typeof value === 'string' && value !== '' ? [value] : [];
}

// Not a regex: the obvious one backtracks, and delivery decides whether an address is real.
export function looksLikeAnEmailAddress(value: string): boolean {
  const parts = value.split('@');

  if (parts.length !== 2) {
    return false;
  }

  const [local, domain] = parts;

  return local.length > 0 && domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}
