const UNIT_NAMES = {
  ln: 'Leo/need',
  mmj: 'MORE MORE JUMP!',
  vbs: 'Vivid BAD SQUAD',
  ws: 'ワンダーランズ×ショウタイム',
  nc: '25時、ナイトコードで。',
};

// Project only cards already admitted by the score statistic's cutoff and source rules.
export function buildVsUnitScoreViews(scoreRows, { vsNames, unitOrder, attributes, attrLabels }) {
  const cards = [];
  for (const { unit, cardsByVs } of scoreRows ?? []) {
    if (!unitOrder.includes(unit)) continue;
    for (const name of vsNames) {
      for (const card of cardsByVs?.[name] ?? []) {
        if (!attributes.includes(card.attr)) continue;
        cards.push({
          ...card, name, unit,
          title: `${name} · ${UNIT_NAMES[unit] || unit} · ${attrLabels[card.attr] || card.attr} #${card.cardId || '-'}`,
        });
      }
    }
  }
  cards.sort((a, b) => Number(a.cardId) - Number(b.cardId));

  return {
    charAttrRows: attributes.map(attr => ({
      attr,
      cells: vsNames.map(name => ({
        name, cards: cards.filter(card => card.attr === attr && card.name === name),
      })),
    })),
    attrUnitRows: unitOrder.map(unit => ({
      unit,
      cells: attributes.map(attr => ({
        attr, cards: cards.filter(card => card.unit === unit && card.attr === attr),
      })),
    })),
  };
}
