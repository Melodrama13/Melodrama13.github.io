import { ref } from 'vue';

/** Clock owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: none.
 */
export function useHistoryClock(ports = {}) {
const SPOILER_CLOCK_INTERVAL_MS = 60 * 1000;

const spoilerNow = ref(new Date());
const birthdayZoneKey = 'pjsk_birthday_schedule_tz_v1';
const birthdayZone = ref('utc8');
try {
  if (localStorage.getItem(birthdayZoneKey) === 'jst') birthdayZone.value = 'jst';
} catch { /* Storage can be disabled. */ }

function setBirthdayZone(zone) {
  birthdayZone.value = zone;
  try { localStorage.setItem(birthdayZoneKey, zone); } catch { /* Keep the in-memory preference. */ }
}

let spoilerClockTimer = 0;

const refreshSpoilerClock = () => {
  spoilerNow.value = new Date();
};


return {
  birthdayZone,
  setBirthdayZone,
  spoilerNow,
  refreshSpoilerClock,
  get spoilerClockTimer() { return spoilerClockTimer; },
  set spoilerClockTimer(value) { spoilerClockTimer = value; },
  SPOILER_CLOCK_INTERVAL_MS,
};
}
