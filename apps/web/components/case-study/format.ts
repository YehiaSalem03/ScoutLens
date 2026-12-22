/**
 * Dates and addresses the case study's parts share. Days are read as UTC, so a freeze date can
 * never slip to the day before in a browser or server west of Greenwich.
 */
const day = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "2001-01-01" as "1 January 2001"; anything unreadable is shown as it is. */
const format = (formatter: Intl.DateTimeFormat, iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : formatter.format(date);
};
export const dayLabel = (iso: string): string => format(day, iso);
export const monthLabel = (iso: string): string => format(month, iso);

export const profileHref = (playerId: number, compSeason: string): string =>
  `/players/${playerId}?comp=${encodeURIComponent(compSeason)}`;
