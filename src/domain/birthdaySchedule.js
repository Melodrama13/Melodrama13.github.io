const HOUR = 3600000;
const DAY = 24 * HOUR;
const MINUTE = 60000;
const JST = 9 * HOUR;
const FLOWER_START = Date.UTC(2025, 9, 1) - JST;
const HOURLY_SHOWS = Array.from({ length: 24 }, (_, i) => i);
const EARLY_SHOWS = [0, 1, 2, 8, 12, 18, 19, 20, 21, 22, 23];
// virtualLiveSchedules 218 and 298 have special daytime slots.
const SPECIAL_SHOWS = {
  '2023/3/19': [0, 1, 2, 8, 11, 12, 13, 16, 19, 22, 23],
  '2024/4/30': [0, 1, 2, 12, 13, 18, 19, 20, 21, 22, 23],
};

const zoneOffset = zone => zone === 'jst' ? JST : 8 * HOUR;
const pad = n => String(n).padStart(2, '0');

function luminance(rgb) {
  const [r, g, b] = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Preserve hue by scaling the RGB channels between the new HSL extrema.
export function birthdayPalette(hex) {
  const color = /^#[\da-f]{6}$/i.test(hex) ? hex : '#8294ac';
  const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
  const min = Math.min(...rgb);
  const max = Math.max(...rgb);
  const lightness = (max + min) / 2;
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1));
  function tone(l) {
    const chroma = (1 - Math.abs(2 * l - 1)) * saturation;
    const channels = rgb.map(v => l + chroma * ((v - min) / (max - min || 1) - 0.5));
    return {
      bar: '#' + channels.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''),
      text: luminance(channels) > 0.179 ? '#000' : '#fff',
    };
  }
  return {
    light: tone(luminance(rgb) > 0.55 ? Math.min(lightness, 0.48) : lightness),
    dark: tone(Math.min(0.72, Math.max(0.64, lightness))),
  };
}

export function formatBirthdayTime(ms, zone) {
  const d = new Date(ms + zoneOffset(zone));
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// gachaCeilExchangeSummaries: month-end alignment in early rounds,
// then a 30-day cap from July 2024 (February still uses the next month).
function exchangeEnd(closeDay) {
  const date = new Date(closeDay + JST);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const early = closeDay < Date.UTC(2024, 6, 1) - JST;
  const last = new Date(Date.UTC(year, month + 2, 0)).getUTCDate();
  const monthEnd = day === new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = Date.UTC(year, month + 1, early && monthEnd ? last : Math.min(day, last)) - JST;
  return (early ? next : Math.min(next, closeDay + 30 * DAY)) + 15 * HOUR;
}

// All intervals are half-open. Live describes scheduled starts, not playback duration.
export function buildBirthdaySchedule({ date, name }, isVs) {
  const [year, month, day] = date.split('/').map(Number);
  const d = Date.UTC(year, month - 1, day) - JST;
  const modern = d >= FLOWER_START;
  const occasion = isVs ? '纪念日' : '生日';
  const label = isVs ? '纪念' : '生日';
  const start = d - (modern ? 4 : 0) * DAY;
  const end = d + (modern ? 3 : 7) * DAY;
  const tracks = [];
  function add(id, label, from, until, hint) {
    tracks.push({ id, label, start: from, end: until, hint });
  }

  add('pool', label + '卡池', start, end, modern ? '新卡与回忆池，抽卡章可换甘露' : '当年新卡及同期复刻');
  if (modern) {
    add('dew', '收集甘露', d - 3 * DAY, d, `打歌 / 烤森双叶采集，${occasion}前截止`);
    add('flower', '浇水养花', d - 3 * DAY, end, '注水收花、制家具与称号，持卡加成');
    add('party', label + '派对', d, end, '烤森摆当年蛋糕举办');
    add('contest', '百景投稿', d, d + 7 * DAY, '投稿与点赞同步');
  }

  // In these three entries the waiting room record refers to a later rerun.
  const room = ['2022/3/19', '2023/5/9', '2023/8/27'].includes(date) ? null : {
    start: date === '2022/8/31' ? d - 105 * HOUR : d - 33 * HOUR,
    end: d + 39 * HOUR,
  };

  const hourly = d >= Date.UTC(2024, 9, 1) - JST;
  const halfPast = name === '镜音连' && (!hourly || year === 2026);
  const hours = hourly ? HOURLY_SHOWS : SPECIAL_SHOWS[date] ?? EARLY_SHOWS;
  const shows = hours.map(h => d + h * HOUR + (h && halfPast ? HOUR / 2 : 0));
  add('live', label + ' Live', d, shows.at(-1) + MINUTE);
  const exchange = { id: 'exchange', label: '抽卡章换卡', start, end: exchangeEnd(end - DAY) };
  return { d, modern, occasion, start, end, tracks, shows, room, exchange };
}

export function birthdayStatus(schedule, now, zone = 'utc8') {
  const { d, start, end, modern, occasion, exchange } = schedule;
  if (now < start - 3 * DAY || now >= exchange.end) return null;
  if (now < start) {
    const offset = zoneOffset(zone);
    const days = Math.floor((start + offset) / DAY) - Math.floor((now + offset) / DAY);
    const badge = days === 0 ? '今晚开池' : days === 1 ? '明日开池' : `${days}天后开池`;
    const minutes = Math.ceil((start - now) / MINUTE);
    const remaining = [minutes >= 60 && Math.floor(minutes / 60) + ' 小时', minutes % 60 && minutes % 60 + ' 分钟'].filter(Boolean);
    return { badge, detail: `距开池还有 ${remaining.join(' ')}` };
  }
  if (now >= d && now < d + DAY) {
    const prefix = now + zoneOffset(zone) < d + JST ? '日服' : '今日';
    const title = prefix + (occasion === '生日' ? '庆生' : '纪念');
    const activities = modern ? '抽卡 / 派对 / 百景' : '抽卡';
    const live = now < schedule.shows.at(-1) + MINUTE ? ' / Live' : '';
    return { badge: prefix + occasion, detail: `${title} · ${activities}${live}` };
  }
  if (modern && now >= d - 3 * DAY && now < d) return { badge: '收集甘露中', detail: '进行中 · 抽卡 / 收集甘露 / 浇水养花' };
  if (modern && now >= d + DAY && now < end) return { badge: '派对·百景中', detail: '进行中 · 抽卡 / 浇水养花 / 派对 / 百景' };
  if (modern && now >= end && now < d + 7 * DAY) return { badge: '百景投稿中', detail: '进行中 · 百景投稿与点赞 / 抽卡章换卡' };
  if (now >= end) return { badge: '换卡中', detail: '抽卡章仍可兑换卡面' };
  return { badge: '抽卡中', detail: modern ? '进行中 · 抽卡 / 抽卡章换甘露' : '进行中 · 抽卡 / 抽卡章换卡' };
}

export function birthdayTimeline(schedule, now, zone) {
  const { tracks, exchange, d, shows } = schedule;
  const offset = zoneOffset(zone);
  const midnight = ms => Math.floor((ms + offset) / DAY) * DAY - offset;
  const first = midnight(Math.min(...tracks.map(t => t.start)));
  const last = midnight(Math.max(...tracks.map(t => t.end)) - 1) + DAY;
  const dates = Array.from({ length: (last - first) / DAY }, (_, i) => {
    const ms = first + i * DAY;
    const date = new Date(ms + offset);
    const day = date.getUTCDate();
    const month = date.getUTCMonth() + 1;
    return { day, month, showMonth: !i || day === 1, today: midnight(now) === ms, birthday: ms + offset === d + JST };
  });
  const format = ms => formatBirthdayTime(ms, zone);
  function describe(t) {
    return {
      ...t,
      range: `${format(t.start)} – ${format(t.end - MINUTE)}`,
      state: now < t.start ? 'future' : now >= t.end ? 'past' : 'active',
    };
  }
  const next = shows.find(ms => ms > now);
  const room = schedule.room && describe(schedule.room);
  const irregular = shows.length === 11;
  const rhythm = irregular ? '11 场' : shows[1] - d === HOUR ? '整点开演'
    : `首场后 ${format(shows[1]).split(' ')[1]} 起每小时一场`;
  const starts = irregular ? shows.map(ms => format(ms).split(' ')[1]).join('、') : rhythm;
  const liveHint = room ? `${starts} · 等候室 ${room.range}` : starts;
  return {
    dates, exchange: describe(exchange), room, rhythm,
    nextShow: now >= d && next ? format(next) : '',
    tracks: tracks.map(t => ({
      ...describe(t),
      hint: t.id === 'live' ? liveHint : t.hint,
      left: 100 * (t.start - first) / (last - first),
      width: 100 * (t.end - t.start) / (last - first),
    })),
  };
}
