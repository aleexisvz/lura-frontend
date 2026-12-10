// Titles that only repeat what the volume number already says, in any of the spellings stored so far.
const GENERIC_VOLUME_TITLE = /^(tomo|volumen|volume|vol\.?)(\s*\d+)?$/i;

// The title someone gave the volume, or "" when it has none of its own.
export function getCustomVolumeTitle(title: string) {
  const trimmed = title.trim();
  return GENERIC_VOLUME_TITLE.test(trimmed) ? "" : trimmed;
}

// A generic label is built from the number, so it stays right after a volume is renumbered.
export function getVolumeLabel(volume: { number: number; title: string }) {
  return getCustomVolumeTitle(volume.title) || `Volume ${volume.number}`;
}
