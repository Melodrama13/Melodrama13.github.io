const DIFFICULTY_ALIASES = {
  easy: 'easy', ez: 'easy',
  normal: 'normal', nm: 'normal', norm: 'normal',
  hard: 'hard', hd: 'hard',
  expert: 'expert', exp: 'expert', ex: 'expert',
  master: 'master', mas: 'master', ma: 'master',
  append: 'append', apd: 'append', app: 'append'
};

export const formatSongDifficultyValue = (level, isPlus = false) => {
  if (!Number.isFinite(level) || level <= 0) return null;
  return isPlus === true ? String(level) + '+' : level;
};

export const parseSongDifficulty = (raw) => {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  const match = typeof raw === 'number' ? null : text.match(/^(\d+(?:\.\d+)?)\s*([+＋])?$/);
  const level = typeof raw === 'number' ? raw : Number(match?.[1]);
  const isPlus = Boolean(match?.[2]);
  const value = formatSongDifficultyValue(level, isPlus);
  if (value === null) return { level: null, isPlus: false, baseText: text, text, sortValue: null };

  return { level, isPlus, baseText: String(level), text: String(value), sortValue: level + (isPlus ? 0.5 : 0) };
};

export const getSongDifficultySortValue = (song, key) =>
  parseSongDifficulty(song?.difficulties?.[key])?.sortValue ?? null;

export const parseSongDifficultyQuery = (rawKeyword) => {
  const keyword = String(rawKeyword ?? '').trim().toLowerCase().replaceAll('＋', '+').replace(/\s+/g, ' ');
  if (keyword === 'plus' || keyword === '加号') return { mode: 'plus-only', diffKey: null };

  const match = keyword.match(/^([a-z]+)? ?(\d+)? ?(\+)?$/);
  if (!match) return null;
  const [, prefix, digits, plus] = match;
  if (prefix && !Object.hasOwn(DIFFICULTY_ALIASES, prefix)) return null;
  // Bare numbers belong to the title and credit search.
  if (!prefix && !plus) return null;
  const diffKey = prefix ? DIFFICULTY_ALIASES[prefix] : null;
  if (!digits) return plus ? { mode: 'plus-only', diffKey } : null;
  const level = Number(digits);
  if (!Number.isFinite(level) || level <= 0) return null;
  return { mode: 'exact', diffKey, level, isPlus: Boolean(plus) };
};

export const matchesSongDifficultyQuery = (song, query) => {
  if (!query || !song?.difficulties) return false;
  const matches = (raw) => {
    const info = parseSongDifficulty(raw);
    if (query.mode === 'plus-only') return info?.isPlus === true;
    return info?.level === query.level && info.isPlus === query.isPlus;
  };
  return query.diffKey
    ? matches(song.difficulties[query.diffKey])
    : Object.values(song.difficulties).some(matches);
};
