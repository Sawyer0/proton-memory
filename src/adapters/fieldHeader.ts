export interface ParsedFieldHeader {
  readonly rawFieldHeader: string;
  readonly electricFieldZ?: number;
}

/**
 * Extracts a verbatim `Field=` header token and, when unambiguous, the signed
 * axial E-field in atomic units. Never negates or silently flips field signs.
 *
 * Gaussian convention: `Field=Z+20` => +20 * 10^-4 a.u. (+0.0020 a.u.).
 */
export function parseFieldHeader(text: string): ParsedFieldHeader | undefined {
  const fieldMatch = text.match(/\bField\s*=\s*([^\s,;)]+)/i);
  if (!fieldMatch) {
    return undefined;
  }

  const rawFieldHeader = fieldMatch[0];
  const valueToken = fieldMatch[1];

  const zFieldMatch = valueToken.match(/^Z([+-]?\d+(?:\.\d+)?)$/i);
  if (zFieldMatch) {
    const scaled = Number(zFieldMatch[1]) * 1e-4;
    if (Number.isFinite(scaled)) {
      return { rawFieldHeader, electricFieldZ: scaled };
    }
  } else if (/^[+-]?0+(?:\.0+)?$/.test(valueToken)) {
    return { rawFieldHeader, electricFieldZ: 0 };
  }

  return { rawFieldHeader };
}
