import { computed, ref } from 'vue';
import { buildCharacterAttributeSummary } from './cardAttributeSummary.js';
import { buildCharacterAttributeCardViews } from './cardAttributeCardViews.js';
import { getCardImageVariantForMode } from '../../utils/cardImageVariants.js';

/** Reactive page adapter; all counting rules live in the shared calculation. */
export function useCardAttributeSummary(inputs) {
  const attrSummaryShowCardImages = ref(false);
  const attrSummaryViewMode = ref('matrix');
  const attrSummaryLatestOnly = ref(false);
  const attrSummaryRarities = ref(['4']);
  const isAttrSummaryBirthdayDisabled = computed(() =>
    attrSummaryViewMode.value === 'skill' && attrSummaryLatestOnly.value);
  const effectiveAttrSummaryRarities = computed(() => isAttrSummaryBirthdayDisabled.value
    ? attrSummaryRarities.value.filter(value => value !== 'birthday')
    : attrSummaryRarities.value);
  const commonInputs = () => ({
    cards: inputs.props.allCards || [],
    names: inputs.presentation.toDisplayOrderedCharNames(Object.keys(inputs.metadata.CHAR_ORDER)),
    isCardWithinLimit: (card) => inputs.eventCatalog.isCardWithinLimit(card, inputs.eventCatalog.safeMaxEventId.value),
    isVirtualSinger: inputs.metadata.isVirtualSinger,
    getUnitByChar: inputs.metadata.getUnitByChar,
    getAnchorId: inputs.presentation.getAttrSummaryCardId,
  });
  const attrSummaryCards = computed(() => attrSummaryShowCardImages.value ? buildCharacterAttributeCardViews({
    ...commonInputs(),
    attrLabels: inputs.constants.ATTR_LABELS,
    getCardSourceDate: inputs.eventCatalog.getCardSourceDate,
    rarities: effectiveAttrSummaryRarities.value,
    viewMode: attrSummaryViewMode.value,
    latestOnly: attrSummaryLatestOnly.value,
    isTrained: card => getCardImageVariantForMode(
      card.CardID, inputs.presentation.navCardImageMode.value, card.Rarity, card.Type
    ) === 'after_training',
  }) : buildCharacterAttributeSummary({
    ...commonInputs(),
    attrs: inputs.constants.ATTRS,
    normalizeAttribute: inputs.eventCatalog.normalizeCardStatsAttribute,
    includeUnitScoreInPureScore: inputs.distribution.includeUnitScoreInPureScore.value,
  }));
  const getAttrSummaryImageSrc = item => inputs.media.buildCardImageSrc(item.cardId, item.name, {
    card: item.rawCard, rarity: item.rarity,
  });
  return {
    attrSummaryCards, attrSummaryShowCardImages, attrSummaryViewMode, attrSummaryLatestOnly,
    attrSummaryRarities, getAttrSummaryImageSrc,
  };
}
