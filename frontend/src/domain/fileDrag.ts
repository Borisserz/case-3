/** True when the OS/browser is dragging real files (not in-app slide reorder). */
export function isExternalFileDrag(
  dataTransfer: DataTransfer | null | undefined,
): boolean {
  const types = dataTransfer?.types;
  if (!types || types.length === 0) return false;
  return Array.from(types).includes("Files");
}

/** Clear the drop overlay when the pointer left the drop root. */
export function leftDropRoot(
  currentTarget: EventTarget | null,
  relatedTarget: EventTarget | null,
): boolean {
  if (!(currentTarget instanceof Element)) return true;
  if (!(relatedTarget instanceof Node)) return true;
  return !currentTarget.contains(relatedTarget);
}
