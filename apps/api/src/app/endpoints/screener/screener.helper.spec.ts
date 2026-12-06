import {
  applyScreenerRules,
  DEFAULT_SCREENER_RULES,
  isUsableScan,
  parseUniverseCsv
} from './screener.helper';

describe('screener.helper (bourse-custom : Top 500 mondial)', () => {
  it('lit le classement mondial (CSV entre guillemets, virgules dans les noms)', () => {
    const csv = [
      '\ufeff"Rank","Name","Symbol","marketcap","price (USD)","country"',
      '"2","Alphabet (Google)","GOOG","3463834501120","281.75","United States"',
      '"1","Apple","AAPL","5026245771264","345.87","United States"',
      '"3","Samsung, Electronics","005930.KS","1","2","South Korea"',
      ''
    ].join('\n');

    expect(parseUniverseCsv(csv, 2)).toEqual([
      { country: 'United States', name: 'Apple', rank: 1, symbol: 'AAPL' },
      {
        country: 'United States',
        name: 'Alphabet (Google)',
        rank: 2,
        symbol: 'GOOG'
      }
    ]);
    expect(parseUniverseCsv(csv, 10)[2].name).toBe('Samsung, Electronics');
    expect(() => parseUniverseCsv('"a","b"\n"1","2"', 5)).toThrow('illisible');
  });

  const item = (over: object) => {
    return {
      country: 'United States',
      name: 'X',
      numberOfAnalysts: 20,
      price: 100,
      rank: 10,
      recommendationMean: 1.2,
      symbol: 'X',
      targetLow: 115,
      targetMedian: 150,
      ...over
    };
  };

  it('garde objectif bas ≥ +10 %, note ≤ 1,3 et ≥ 10 analystes, meilleur potentiel bas en haut', () => {
    const result = applyScreenerRules(
      [
        item({ symbol: 'OK1', targetLow: 117 }),
        item({ symbol: 'OK2', targetLow: 126 }),
        item({ symbol: 'BAS', targetLow: 109 }), // +9 %
        item({ recommendationMean: 1.31, symbol: 'NOTE' }),
        item({ numberOfAnalysts: 3, symbol: 'PEU' }),
        item({ rank: 600, symbol: 'HORS' }), // hors du top 500
        item({ recommendationMean: undefined, symbol: 'SANS' })
      ],
      DEFAULT_SCREENER_RULES
    );

    expect(result.map(({ symbol }) => symbol)).toEqual(['OK2', 'OK1']);
    expect(result[0].lowPotential).toBeCloseTo(0.26);
    expect(result[0].medianPotential).toBeCloseTo(0.5);
  });

  it('les règles sont modifiables (ex. note ≤ 1,5, 5 analystes)', () => {
    const items = [
      item({ recommendationMean: 1.45, symbol: 'A' }),
      item({ numberOfAnalysts: 6, symbol: 'B' })
    ];

    expect(applyScreenerRules(items, DEFAULT_SCREENER_RULES)).toEqual([]);
    expect(
      applyScreenerRules(items, {
        ...DEFAULT_SCREENER_RULES,
        minAnalysts: 5,
        recommendationMax: 1.5
      }).map(({ symbol }) => symbol)
    ).toEqual(['A', 'B']);
  });

  it('refuse une analyse où Yahoo n’a presque rien renvoyé', () => {
    expect(isUsableScan([item({}), item({ price: undefined })])).toBe(true);
    expect(
      isUsableScan([
        item({}),
        item({ price: undefined }),
        item({ recommendationMean: undefined })
      ])
    ).toBe(false);
    expect(isUsableScan([])).toBe(false);
  });
});
