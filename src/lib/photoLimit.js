// The photo gallery holds at most MAX_PHOTOS pictures per profile, unless the admin has lifted the limit for that person
// (Admin > Users > "Photo limit lifted"; the database then allows more, see supabase/migrations/0059_photo_limit_exempt.sql).
// MAX_PHOTOS must equal the default in the database trigger limit_photos() / photo_limit_of(). The database is the real enforcement;
// this file only lets the screens stop early and explain themselves. Every helper takes the person's own `limit` and falls back to 15.
export const MAX_PHOTOS = 15;

const n = (count) => Math.max(0, Math.floor(Number(count) || 0));
const lim = (limit) => (Number(limit) >= 1 ? Math.floor(Number(limit)) : MAX_PHOTOS);

/** How many more photos can be added. Never negative: a profile that already has more than the limit has 0 left. */
export const photosLeft = (count, limit = MAX_PHOTOS) => Math.max(0, lim(limit) - n(count));

/** A profile that was created before the limit can hold more than its limit. Those photos are kept, nothing more can be added. */
export const isOverPhotoLimit = (count, limit = MAX_PHOTOS) => n(count) > lim(limit);

/** Splits a multi-file pick into the files that still fit and the number that do not.
 *  The first files of the pick are the ones that are kept. */
export function fitPhotos(files, count, limit = MAX_PHOTOS) {
  const list = Array.from(files || []);
  const room = photosLeft(count, limit);
  return { take: list.slice(0, room), skipped: Math.max(0, list.length - room), room };
}

/** One sentence for the screen when no more photos can be added; '' while there is still room. */
export function photoLimitNote(count, limit = MAX_PHOTOS) {
  const c = n(count), l = lim(limit);
  if (c > l) return `You have ${c} photos, which is over the limit of ${l}. Your photos are kept, but you cannot add new ones until you delete some.`;
  if (c === l) return `You have ${l} of ${l} photos. Delete one to add another.`;
  return '';
}

/** The message shown after a multi-file pick: what was added, and why some files were left out. */
export function addedPhotosMessage(added, picked, limit = MAX_PHOTOS) {
  const a = n(added), p = n(picked);
  if (a < p) return `Added ${a} of ${p} photos. The limit is ${lim(limit)} photos, so the rest were not added.`;
  return a === 1 ? 'Photo added' : 'Photos added';
}
