/**
 * What a person calls a player. StatsBomb's legal `name` is often the full registered name
 * ("Sergio Leonel Agüero del Castillo"); `nickname` is the known name ("Sergio Agüero"). Every
 * player-facing string uses these two helpers so the legal name never reaches a screen raw.
 */
export interface PlayerNameParts {
  name: string;
  nickname?: string | null | undefined;
}

/** The nickname when there is one, else the legal name. */
export function displayName(p: PlayerNameParts): string {
  const nick = p.nickname?.trim();
  return nick ? nick : p.name;
}

/** The last word of the display name: "Agüero", "Fàbregas", "Cazorla". */
export function shortName(p: PlayerNameParts): string {
  const full = displayName(p).trim();
  const last = full.split(/\s+/).at(-1);
  return last ? last : full;
}
