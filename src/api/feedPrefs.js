import { supabase, unwrap } from '../lib/client.js';

/* Feed Tuner on the account: profiles.feed_prefs (0062). The column is private, so it is read through my_feed_prefs() and written with a plain update
 * of the person's own row. Both throw on failure; the store (lib/feedAlgoStore.js) decides what a failure means (it keeps working from this browser). */

/** @returns {Promise<object|null>} the saved value, or null when this account has never synced Feed Tuner */
export async function loadFeedPrefs() {
  const v = unwrap(await supabase.rpc('my_feed_prefs'));
  return v && typeof v === 'object' ? v : null;
}

/** @param {string} userId @param {object} value the wire shape built by the store */
export async function saveFeedPrefs(userId, value) {
  const { error } = await supabase.from('profiles').update({ feed_prefs: value }).eq('id', userId);
  if (error) throw error;
}
