// ───────────────────────── keyboard: key ids ─────────────────────────

// Letters follow the layout (Dvorak, AZERTY…); digits, arrows and
// punctuation keys follow physical position; anything else uses e.key.
export const keyId = (e: KeyboardEvent): string => {
  const code = e.code || '';
  const key = e.key || '';
  let name: string;
  let shiftCounts = true;
  if (/^[a-z]$/i.test(key)) name = key.toLowerCase();
  else if (code.startsWith('Key')) name = code.slice(3).toLowerCase();
  else if (code.startsWith('Digit')) name = code.slice(5);
  else if (/^Numpad\d$/.test(code)) name = code.slice(6);
  else if (/^(Arrow(Left|Right|Up|Down)|Space|Home|End|Comma|Period|Escape)$/.test(code)) name = code;
  else {
    name = key; // '?' etc.: Shift is already part of the character
    shiftCounts = false;
  }
  return (
    (e.ctrlKey || e.metaKey ? 'C-' : '') +
    (e.altKey ? 'A-' : '') +
    (e.shiftKey && shiftCounts ? 'S-' : '') +
    name
  );
};
