import { getCardImageVariantForMode } from '../../utils/cardImageVariants.js';
import { CARD_STATISTICS_VS_NAMES } from './cardStatisticsRules.js';

export const FESTIVAL_RARITIES = [
  { value: '4', label: '四星', buckets: ['four', 'fes'] },
  { value: '3', label: '三星', buckets: ['three'] },
  { value: '2', label: '二星', buckets: ['two'] },
];

function artwork(entry, rawCard, year, label, attrLabels, mode) {
  const { baseName, cardId, attr, frameRarity, isFes, isPermOnly } = entry;
  const ribbonLabel = isFes ? 'FES限定' : '';
  const cardName = String(rawCard?.CardName || '').trim();
  const eventId = String(rawCard?.EventID || '').trim();
  const details = [
    label, attrLabels[attr], ribbonLabel || (isPermOnly && '常驻'),
    Number(year) > 0 && `${year}年`, eventId && `#${eventId}`,
  ];
  return {
    key: entry.key, cardId, rawCard, baseName, name: entry.name, frameRarity, attr,
    orderId: entry.orderId, unit: entry.unitLogo ? entry.unit : '',
    ribbonLabel, isPermanent: isPermOnly,
    trained: getCardImageVariantForMode(cardId, mode, frameRarity, rawCard?.Type) === 'after_training',
    title: [baseName, cardName !== '-' && cardName].filter(Boolean).join(' · ')
      + '\n' + details.filter(Boolean).join(' · '),
  };
}

function buildSegments(groups, festivals) {
  const segments = groups.map((group, column) => ({
    ...group,
    rows: festivals.map(({ festival, anchorId, rows }) => ({
      festival, anchorId, cells: rows.map(row => row[column]).filter(Boolean),
    })),
    style: { '--fc-cols': group.characters.length },
  }));
  // Each run of adjacent units shares the tallest stack in each festival row.
  for (const n of [1, 2, 3, 6]) {
    for (let start = 0; start < segments.length; start += n) {
      const line = segments.slice(start, start + n);
      festivals.forEach((_, r) => {
        const height = Math.max(1, ...line.flatMap(segment => segment.rows[r].cells.map(cell => cell.cards.length)));
        for (const segment of line) segment.style[`--fest-r${r}-n${n}`] = height;
      });
    }
  }
  return segments;
}

/** The original year rows already apply event eligibility, year rollover and FES settings.
 * Both layouts share the same cells, independent of the count table's rank merging.
 */
export function buildFestivalNoFourCharsMap({ stats = [], allNames = [] }) {
  const result = {};
  for (const { festival, yearRows = [], noneChars = [] } of stats) {
    const fourSet = new Set();
    for (const row of yearRows) {
      for (const bucket of ['four', 'fes']) {
        for (const entry of row[bucket] || []) {
          if (entry?.baseName) fourSet.add(entry.baseName);
        }
      }
    }
    const noneSet = new Set((noneChars || []).map(item => item?.name).filter(Boolean));
    result[festival] = allNames
      .filter(name => !noneSet.has(name) && !fourSet.has(name))
      .map(name => ({ name, count: 0 }));
  }
  return result;
}

export function buildFestivalCardViews({ stats, groups: unitGroups, cards, rarities = ['4'], attrLabels, mode, latestOnly = false }) {
  const selected = FESTIVAL_RARITIES.filter(option => rarities.includes(option.value));
  const hasMultipleRarities = selected.length > 1;
  if (!selected.length) return { unitViews: [], characterMatrix: [], hasMultipleRarities };

  // Keep the standard VS order here without reordering the shared special-limited groups.
  const groups = unitGroups.map(group => group.unit !== 'vs' ? group : {
    ...group,
    characters: [...group.characters].sort((a, b) =>
      CARD_STATISTICS_VS_NAMES.indexOf(a.name) - CARD_STATISTICS_VS_NAMES.indexOf(b.name)),
  });

  // Announced cards may share a placeholder ID. Never attach another card's metadata.
  const byId = new Map();
  for (const card of cards) {
    if (Number(card.CardID) > 0) byId.set(String(card.CardID).trim(), card);
  }
  const unitViews = stats.map(({ festival, anchorId, yearRows }) => {
    const byName = new Map();
    let count = 0;
    for (const row of yearRows) {
      for (const { buckets, label } of selected) {
        for (const bucket of buckets) {
          for (const entry of row[bucket]) {
            if (!byName.has(entry.baseName)) byName.set(entry.baseName, []);
            byName.get(entry.baseName).push(artwork(entry, byId.get(entry.cardId), row.year, label, attrLabels, mode));
            count++;
          }
        }
      }
    }
    const rows = Array.from({ length: 6 }, (_, index) => groups.map(group => {
      const char = group.characters[index];
      if (!char) return null;
      const items = byName.get(char.name) || [];
      items.sort((a, b) => a.orderId - b.orderId || Number(a.cardId) - Number(b.cardId));
      return { ...char, totalCount: items.length, cards: latestOnly ? items.slice(-1) : items };
    }));
    const caption = `共 ${count} 张 · ${selected.map(item => item.label).join('、')}${latestOnly ? ' · 仅最新' : ''}`;
    return { festival, anchorId, groups, rows, caption };
  });
  return { unitViews, characterMatrix: buildSegments(groups, unitViews), hasMultipleRarities };
}
