// Untrusted text: what a document may hold, and how any of it is shown (whitepaper §4.4.9 steps 3
// and 6, §4.7 "Display spoofing").

/** The text of UTF-8 bytes. A byte order mark stays in it. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('is not valid UTF-8');
  }
}

/** A document's text. Throws if the bytes break the rules for documents. */
export function documentText(bytes: Uint8Array): string {
  const text = decodeText(bytes);
  if (text.startsWith('\uFEFF')) throw new Error('begins with a byte order mark');
  // A carriage return is one of them, so lines end with a line feed only.
  const control = /[^\P{Cc}\n\t]/u.exec(text);
  if (control) throw new Error(`holds the control character ${visible(control[0])}`);
  return text;
}

/**
 * Every character that could hide, move or reorder text, or that looks like a space and isn't
 * one: controls, format characters, unassigned and private ones, separators but the plain space,
 * those Unicode says to draw as nothing, and the empty Braille pattern.
 */
const HIDDEN = /[[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]--[ ]]/gv;

/** One line of text with every hidden character written as `<U+XXXX>`, line feeds included. */
export const visible = (text: string): string =>
  text.replace(HIDDEN, (character) => {
    const code = (character.codePointAt(0) as number).toString(16).toUpperCase();
    return `<U+${code.padStart(4, '0')}>`;
  });

/** Runs `read`; a failure names the file, with nothing hidden in the name. */
export function naming<T>(name: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new Error(`${visible(name)}: ${(error as Error).message}`);
  }
}
