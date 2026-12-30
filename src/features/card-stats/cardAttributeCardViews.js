import { getCardYearTypeInfo } from './cardYearCardTypes.js';
import { CARD_STATISTICS_ATTRIBUTES, normalizeCardStatisticsAttribute } from './cardStatisticsRules.js';

export const ATTR_SUMMARY_RARITIES = [
  { value: '4', label: '四星' }, { value: '3', label: '三星' },
  { value: '2', label: '二星' }, { value: '1', label: '一星' },
  { value: 'birthday', label: '生日' },
];
export const ATTR_SUMMARY_SKILLS = [
  { value: 'score_up', label: '普分' }, { value: 'p_score', label: 'P分' },
  { value: 'fes', label: 'FES' }, { value: 'unit_score', label: '团分' },
  { value: 'accuracy', label: '判卡' }, { value: 'recovery', label: '奶卡' },
  { value: 'birthday', label: '生日' },
];

const unitIcons = new Set(['ln', 'mmj', 'vbs', 'ws', 'nc', 'vs']);
const normalize = value => String(value ?? '').trim().toLowerCase();

export function classifyAttrSummarySkill(card) {
  const skill = normalize(card.Skill);
  const type = normalize(card.Type);
  if (normalize(card.Rarity) === 'birthday' || skill === 'birthday') return { group: 'birthday', detailLabel: '生日' };
  if (skill === 'bfes_up' || type === 'bfes') return { group: 'fes', detailLabel: 'BFES' };
  if (['cfes_l', 'cfes_j'].includes(skill) || type === 'cfes') return { group: 'fes', detailLabel: 'CFES' };
  const option = ATTR_SUMMARY_SKILLS.find(item => item.value === skill && skill !== 'fes');
  return option ? { group: skill, detailLabel: option.label } : null;
}

function cardTitle(item, attrLabels) {
  const { name, rawCard, rarity, attribute, detailLabel, limitedLabel, date } = item;
  const title = String(rawCard.CardName || '').trim();
  const event = String(rawCard.EventID ?? '').trim();
  const details = [
    ATTR_SUMMARY_RARITIES.find(option => option.value === rarity)?.label,
    attrLabels[attribute], detailLabel, limitedLabel,
    date && `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`,
    /^\d+$/.test(event) && `#${event}`,
  ];
  return [name, title !== '-' && title].filter(Boolean).join(' · ') + '\n' + details.filter(Boolean).join(' · ');
}

// Sort once per character. Every cell is a subsequence of this same chronology.
export function buildCharacterAttributeCardViews({
  cards, names, isVirtualSinger, isCardWithinLimit, getCardSourceDate, attrLabels,
  getAnchorId = () => '', getUnitByChar = () => 'vs', isTrained = () => false,
  rarities, skills = ATTR_SUMMARY_SKILLS.map(option => option.value),
  viewMode = 'matrix', latestOnly = false,
}) {
  const selected = ATTR_SUMMARY_RARITIES.filter(option => rarities.includes(option.value));
  const selectedSkills = ATTR_SUMMARY_SKILLS.filter(({ value }) =>
    skills.includes(value) && (value !== 'birthday' || rarities.includes('birthday')));
  if (!selected.length || !selectedSkills.length) return [];

  const byName = new Map(names.map(name => [name, []]));
  for (const rawCard of cards) {
    const name = String(rawCard.Name || '').trim();
    const rarity = normalize(rawCard.Rarity);
    const attribute = normalizeCardStatisticsAttribute(rawCard.Attribute);
    if (!byName.has(name) || !rarities.includes(rarity) || !attribute || !isCardWithinLimit(rawCard)) continue;
    const skill = classifyAttrSummarySkill(rawCard);
    if (!skill || !selectedSkills.some(option => option.value === skill.group)) continue;
    const vs = isVirtualSinger(name);
    if (!vs && skill.group === 'unit_score') continue;
    const affiliation = normalize(rawCard.Affiliation);
    const item = {
      name, rawCard, cardId: Number(rawCard.CardID), rarity, attribute, ...skill,
      date: getCardSourceDate(rawCard), trained: isTrained(rawCard),
      unit: vs && unitIcons.has(affiliation) ? affiliation : '',
      limitedLabel: getCardYearTypeInfo(rawCard).limitedLabel,
    };
    item.title = cardTitle(item, attrLabels);
    byName.get(name).push(item);
  }

  const rarityLabel = selected.length === ATTR_SUMMARY_RARITIES.length
    ? '全稀有度' : selected.map(option => option.label).join('、');
  const cell = (key, items) => ({
    key, totalCount: items.length, items: latestOnly ? items.slice(-1) : items,
  });
  const views = [];
  for (const [name, items] of byName) {
    const groups = selectedSkills.filter(option => option.value !== 'unit_score' || isVirtualSinger(name));
    if (!groups.length) continue;
    items.sort((a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity) || a.cardId - b.cardId);
    const rows = viewMode === 'skill'
      ? groups.map(({ value, label }) => {
        const matches = items.filter(item => item.group === value);
        return { key: value, label, totalCount: matches.length, cells: [cell(value, matches)] };
      })
      : CARD_STATISTICS_ATTRIBUTES.map(attr => {
        const matches = items.filter(item => item.attribute === attr);
        const cells = viewMode === 'matrix'
          ? groups.map(({ value }) => cell(value, matches.filter(item => item.group === value)))
          : [cell(attr, matches)];
        return { key: attr, attr, totalCount: matches.length, cells };
      });
    const columns = viewMode === 'matrix' ? groups.map(({ value, label }, index) => ({
      key: value, label,
      totalCount: rows.reduce((sum, row) => sum + row.cells[index].totalCount, 0),
      maxVisible: Math.max(...rows.map(row => row.cells[index].items.length)),
      hasCountLabel: latestOnly && rows.some(row => row.cells[index].totalCount > 1),
    })) : [];
    views.push({
      name, unit: getUnitByChar(name), anchorId: getAnchorId(name), rows, columns, totalCount: items.length,
      hasMultipleRarities: selected.length > 1,
      summary: `共 ${items.length} 张 · ${rarityLabel}${latestOnly ? ' · 仅最新' : ''}`,
    });
  }
  return views.some(view => view.totalCount) ? views : [];
}
