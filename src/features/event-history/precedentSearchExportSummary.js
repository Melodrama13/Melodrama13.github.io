import { normalizeMilestoneRules } from './milestoneRules.js';
import { getQueryRuleGroups } from './precedentRuleGroups.js';
import { achievementProject, queryFamily, QUERY_FAMILIES, sequenceOptions } from './precedentQueryDefinitions.js';
import { getPrecedentQueryControls } from './precedentQueryControls.js';
import { getQueryPeriods } from './precedentPeriods.js';
import { PRECEDENT_ATTRIBUTE_LABELS, PRECEDENT_SKILL_LABELS } from './precedentRecords.js';
import { CONFIGURATION_SKILLS, CONFIGURATION_UNITS } from './precedentPoolQueries.js';
import { cleanPart, captureTimestamp } from './historyPrecedentCaptureClone.js';

export const SEARCH_SINGLE_PAGE_LIMIT = 30;
export const SEARCH_PAGE_SIZE_DESKTOP = 30;
export const SEARCH_PAGE_SIZE_MOBILE = 20;
export const resolveSearchPageSize = width => width > 0 && width <= 520 ? SEARCH_PAGE_SIZE_MOBILE : SEARCH_PAGE_SIZE_DESKTOP;

export function planSearchExportPages(total, { pageSize = SEARCH_PAGE_SIZE_DESKTOP, scope = 'all',
  visibleCount = total, hasProgress = false, hasCompletion = false } = {}) {
  const size = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : SEARCH_PAGE_SIZE_DESKTOP;
  const limit = scope === 'visible' ? Math.min(Math.max(0, visibleCount), total) : total;
  const totalPages = scope === 'visible' || total <= SEARCH_SINGLE_PAGE_LIMIT ? 1 : Math.ceil(total / size);
  return Array.from({ length: totalPages }, (_, index) => ({
    page: index + 1, totalPages, start: index * size,
    end: index + 1 === totalPages ? limit : (index + 1) * size,
    includeProgress: Boolean(hasProgress && !index),
    includeCompletion: Boolean(hasCompletion && index + 1 === totalPages),
    truncatedTo: limit < total ? limit : null
  }));
}

export function formatThreshold(raw, resolved) {
  if (raw === '' || raw == null) return '不限';
  return ['MAX', 'MIN'].includes(raw) && Number.isFinite(resolved) ? resolved + '（' + raw + '）' : String(raw);
}

function ruleGroups(query, rules) {
  const defaults = normalizeMilestoneRules();
  const current = normalizeMilestoneRules(rules);
  const localDefaults = {
    gapExcludeMiku: query.gapMetric !== 'limited',
    includeFes: query.type === 'period' && query.metric === 'unitFour' || query.type === 'sequence' && query.sequence === 'festival',
    includeIncomplete: true, newYearNextYear: true
  };
  return getQueryRuleGroups(query).map(({ label, options }) => ({
    label, options: options.map(({ key, label, target }) => {
      const shared = target === 'milestone';
      const enabled = Boolean(shared ? current[key] : query[key]);
      return { key, label, enabled, isChanged: enabled !== Boolean(shared ? defaults[key] : localDefaults[key]) };
    })
  }));
}

const scopeOptions = Object.entries({ all: '全角色', oc: '全OC', ...CONFIGURATION_UNITS }).map(([value, label]) => ({ value, label }));
const optionLabel = (options, value) => options.find(item => item.value === value)?.label || value || '不限';
const activity = value => ({ box: '箱活', mix: '混活', collab: '联动' })[value] || value || '不限';
const poolType = value => ({ perm: '常驻', limited: '限定' })[value] || value || '不限';

function slotLabel(slot, index) {
  const labels = [{ 4: '四星', 3: '三星', 2: '二星' }[slot.rarity ?? '4'], CONFIGURATION_SKILLS[slot.skill],
    PRECEDENT_ATTRIBUTE_LABELS[slot.attribute], CONFIGURATION_UNITS[slot.unit]];
  return '卡片 ' + (index + 1) + '：' + (labels.filter(Boolean).join(' · ') || '任意');
}

// Use the form's field definitions with a snapshot only. Hidden fields from a previous selection must not leak into the header.
function summaryFields(query, family, catalog) {
  const periods = family === 'period' && catalog && query.periodValue && query.periodValue !== 'all'
    ? getQueryPeriods(catalog, { ...query, periodValue: 'all' }) : [];
  const { core, secondary } = getPrecedentQueryControls({
    draft: query, family: { value: family }, project: { value: achievementProject(query) },
    attributeLabels: PRECEDENT_ATTRIBUTE_LABELS, skillLabels: PRECEDENT_SKILL_LABELS, scopeOptions,
    catalog: { value: { characters: [] } }, characterOptions: { value: [] },
    periodOptions: { value: periods }, sequences: { value: sequenceOptions(query) },
    quantityOptions: { value: [] }, draftColorBounds: { value: {} }
  });
  return [...core, ...secondary];
}

export function buildSearchExportSummary(query, rules, { resultThreshold, catalog } = {}) {
  const family = queryFamily(query);
  const familyLabel = optionLabel(QUERY_FAMILIES, family);
  const orderLabel = { first: '首次', latest: '最近' }[query.order] || '全部';
  const quantity = formatThreshold(query.threshold, resultThreshold);
  const chips = [], slotChips = [];
  let projectLabel, subjectLabel = '';
  if (family === 'pool') {
    projectLabel = '卡池配置';
    chips.push('UP数：' + quantity, '活动：' + activity(query.eventType), '卡池：' + poolType(query.gachaType));
    slotChips.push(...(query.cardSlots || []).map(slotLabel));
  } else {
    const [project, ...fields] = summaryFields(query, family, catalog);
    const projectKey = family === 'achievement' ? achievementProject(query) : query[project.key];
    projectLabel = optionLabel(project.groups.flatMap(group => group.options), projectKey);
    if (query.type === 'lineup') {
      projectLabel = projectKey === 'pairFirst' ? '首次同池' : '同池配置';
      chips.push('活动：' + activity(query.eventType), '卡池：' + poolType(query.gachaType),
        '条件：' + ({ atLeast: '至少', atMost: '至多' }[query.operator] || '恰好'));
      if (query.secondCharacter) chips.push('同行角色：' + query.secondCharacter);
    }
    for (const field of fields) {
      const raw = query[field.key];
      const choices = field.options || field.groups?.flatMap(group => group.options) || [];
      const label = field.key === 'threshold' ? quantity : optionLabel(choices, raw ?? choices[0]?.value);
      chips.push(field.label + '：' + label);
      if (field.key === 'affiliation') subjectLabel = [raw ? label : '五团', query.character].filter(Boolean).join('_');
      else if (field.key === 'scope' || field.key === 'character' && raw && query.metric !== 'vsUnitFour') subjectLabel = label;
    }
  }
  return { family, familyLabel, projectLabel, orderLabel, subjectLabel, chips, slotChips, ruleGroups: ruleGroups(query, rules) };
}

export function precedentSearchPngName(summary, page, now = new Date()) {
  const parts = [summary.familyLabel, summary.projectLabel, summary.subjectLabel]
    .map(part => cleanPart([...cleanPart(part)].slice(0, 32).join('')));
  const suffix = page.totalPages > 1 ? '第' + page.page + '页_共' + page.totalPages + '页'
    : page.truncatedTo != null ? '前' + page.truncatedTo + '项' : '';
  return ['pjsk_precedent', ...parts, suffix, captureTimestamp(now)].filter(Boolean).join('_') + '.png';
}
