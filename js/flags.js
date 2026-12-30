// A yes or no the user gives to single questions: the star, and what is left out of the score.
// Each one is a setting of its own, "<name>/<key>", so what was set on two devices adds up in the sync. Taken back: value false.
// key: see keyOf in level.js. For a question the user added it is the id of its card.
import * as db from './db.js';

const NAMES = ['star', 'off'];
export const isFlagId = (id) => typeof id === 'string' && NAMES.some((name) => id.startsWith(`${name}/`));
export const isFlag = (setting) => isFlagId(setting?.id) && typeof setting.value === 'boolean';

// The keys that are set
export const getFlags = async (name) => new Set((await db.startingWith('settings', `${name}/`)).filter((s) => s.value).map((s) => s.id.slice(name.length + 1)));
export const setFlag = (name, key, on) => db.setSetting(`${name}/${key}`, on);
