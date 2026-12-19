import {
  closeTime,
  companyKey,
  conversionsNeeded,
  dateOfTime,
  defaultRange,
  isRangeAvailable,
  lastTrades,
  placementPrice,
  seriesWithTrades,
  snapDate,
  Trade,
  tradesForAsset,
  tradesFromActivities,
  tradesOnDay,
  valueOnTradeDate
} from './trade-markers.helper';

const RANGES = [30, 91, 182, 365, 1826, 3652, 0];

/** Un point par jour du `from` au `to` (inclus) */
function points(from: string, to: string) {
  const result = [];

  for (
    let d = new Date(`${from}T00:00:00Z`);
    d <= new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    result.push({ date: d.toISOString().slice(0, 10), value: 100 });
  }

  return result;
}

describe('trade-markers.helper (bourse-custom)', () => {
  const trades: Trade[] = [
    { date: '2026-03-02', price: 10, type: 'BUY' },
    { date: '2026-10-03', price: 12, type: 'BUY' },
    { date: '2026-06-10', price: 15, type: 'SELL' },
    { date: '2025-01-05', price: 9, type: 'SELL' }
  ];

  it('garde la dernière entrée et la dernière sortie, dans l’ordre chronologique', () => {
    expect(lastTrades(trades)).toEqual([
      { date: '2026-06-10', price: 15, type: 'SELL' },
      { date: '2026-10-03', price: 12, type: 'BUY' }
    ]);
    expect(lastTrades([])).toEqual([]);
  });

  it('place un marqueur sur le premier jour coté à la date de l’opération ou après', () => {
    const pts = [
      { date: '2026-10-02', value: 1 },
      { date: '2026-10-05', value: 2 }
    ];

    expect(snapDate(pts, '2026-10-03')).toBe('2026-10-05'); // samedi → lundi
    expect(snapDate(pts, '2026-10-09')).toBe('2026-10-05'); // après le dernier cours
    expect(snapDate(pts, '2026-09-01')).toBeUndefined(); // avant l’historique
  });

  it('désactive les périodes plus longues que l’historique', () => {
    const cinqAns = points('2021-12-01', '2026-12-01');

    expect(isRangeAvailable(cinqAns, 1826)).toBe(true);
    expect(isRangeAvailable(cinqAns, 3652)).toBe(false);
    expect(isRangeAvailable(cinqAns, 0)).toBe(true);
    expect(isRangeAvailable(points('2016-11-20', '2026-12-01'), 3652)).toBe(
      true
    );
  });

  it('ouvre sur 1 an, ou plus long pour montrer la dernière entrée / sortie', () => {
    const histo = points('2016-01-01', '2026-12-01');

    expect(
      defaultRange(
        histo,
        [{ date: '2026-03-02', price: 1, type: 'BUY' }],
        RANGES
      )
    ).toBe(365);
    expect(
      defaultRange(
        histo,
        [{ date: '2024-06-01', price: 1, type: 'BUY' }],
        RANGES
      )
    ).toBe(1826);
    expect(
      defaultRange(
        histo,
        [{ date: '2015-06-01', price: 1, type: 'BUY' }],
        RANGES
      )
    ).toBe(0);
    expect(defaultRange(histo, [], RANGES)).toBe(365);
  });

  it('convertit les opérations de l’API (achats et ventes seulement)', () => {
    expect(
      tradesFromActivities([
        {
          date: new Date(2026, 9, 3),
          type: 'BUY',
          unitPrice: 10,
          unitPriceInAssetProfileCurrency: 11
        },
        { date: new Date(2026, 10, 12), type: 'SELL', unitPrice: 20 },
        { date: new Date(2026, 10, 15), type: 'DIVIDEND', unitPrice: 1 }
      ])
    ).toMatchObject([
      { currency: undefined, date: '2026-10-03', price: 11, type: 'BUY' },
      { currency: undefined, date: '2026-11-12', price: 20, type: 'SELL' }
    ]);
  });

  it('reprend les opérations d’une autre cotation de la même action (même ISIN)', () => {
    const goog = { isin: 'US02079K1079', symbol: 'GOOG' };
    const abec = { currency: 'EUR', isin: 'US02079K1079', symbol: 'ABEC.DE' };
    const autre = { currency: 'EUR', isin: 'FR0000120271', symbol: 'TTE.PA' };
    const activites = [
      {
        assetProfile: abec,
        date: new Date(2026, 9, 3),
        type: 'BUY',
        unitPrice: 150
      },
      {
        assetProfile: autre,
        date: new Date(2026, 9, 4),
        type: 'BUY',
        unitPrice: 60
      }
    ];

    expect(tradesForAsset(activites, goog)).toMatchObject([
      {
        currency: 'EUR',
        date: '2026-10-03',
        price: 150,
        type: 'BUY',
        via: 'ABEC.DE'
      }
    ]);
    // sans ISIN ni nom : pas de rapprochement
    expect(tradesForAsset(activites, { symbol: 'GOOG' })).toEqual([]);
    // des opérations sur la cotation elle-même : elles priment
    expect(
      tradesForAsset(
        [
          ...activites,
          {
            assetProfile: { ...goog, currency: 'USD' },
            date: new Date(2026, 10, 1),
            type: 'SELL',
            unitPrice: 180
          }
        ],
        goog
      )
    ).toMatchObject([
      { currency: 'USD', date: '2026-11-01', price: 180, type: 'SELL' }
    ]);
  });

  it('donne le cours de la courbe le jour du marqueur', () => {
    const pts = [
      { date: '2026-10-02', value: 170 },
      { date: '2026-10-05', value: 175 }
    ];

    expect(valueOnTradeDate(pts, '2026-10-03')).toBe(175);
    expect(valueOnTradeDate(pts, '2026-09-01')).toBeUndefined();
  });

  it('sans ISIN, rapproche les cotations par nom de société', () => {
    expect(companyKey('Alphabet Inc.')).toBe('alphabet');
    expect(companyKey('ALPHABET INC. CL.C')).toBe('alphabet');
    expect(companyKey('TotalEnergies SE')).toBe('totalenergies');

    const activites = [
      {
        assetProfile: {
          currency: 'EUR',
          isin: null,
          name: 'Alphabet Inc.',
          symbol: 'ABEC.DE'
        },
        date: new Date(2026, 9, 3),
        type: 'BUY',
        unitPrice: 150
      },
      {
        assetProfile: {
          currency: 'EUR',
          isin: null,
          name: 'Airbus SE',
          symbol: 'AIR.PA'
        },
        date: new Date(2026, 9, 4),
        type: 'BUY',
        unitPrice: 160
      }
    ];

    expect(
      tradesForAsset(activites, {
        isin: null,
        name: 'Alphabet Inc.',
        symbol: 'GOOG'
      })
    ).toMatchObject([
      {
        currency: 'EUR',
        date: '2026-10-03',
        price: 150,
        type: 'BUY',
        via: 'ABEC.DE'
      }
    ]);
    // deux ISIN connus et différents : pas de rapprochement, même avec un nom proche
    expect(
      tradesForAsset(
        [
          {
            ...activites[0],
            assetProfile: { ...activites[0].assetProfile, isin: 'US02079K3059' }
          }
        ],
        { isin: 'US02079K1079', name: 'Alphabet Inc.', symbol: 'GOOG' }
      )
    ).toEqual([]);
  });

  describe('placement exact des opérations', () => {
    const pts = [
      { date: '2026-10-02', value: 170 },
      { date: '2026-10-05', value: 175 }
    ];
    const achatEur: Trade = {
      currency: 'EUR',
      date: '2026-10-03',
      price: 150,
      type: 'BUY',
      via: 'ABEC.DE'
    };

    it('place le point au prix réel, pas sur la courbe', () => {
      expect(
        placementPrice(
          { currency: 'USD', date: '2026-10-03', price: 168.2, type: 'BUY' },
          pts,
          'USD'
        )
      ).toBe(168.2);
      expect(
        placementPrice(
          { date: '2026-10-03', price: 168.2, type: 'BUY' },
          pts,
          'USD'
        )
      ).toBe(168.2);
    });

    it('autre devise : prix converti, sinon cours de la courbe ce jour-là', () => {
      expect(
        placementPrice({ ...achatEur, chartPrice: 163.4 }, pts, 'USD')
      ).toBe(163.4);
      expect(placementPrice(achatEur, pts, 'USD')).toBe(175);
    });

    it('liste les conversions à demander (dernière entrée / sortie seulement)', () => {
      expect(conversionsNeeded([achatEur], 'USD')).toEqual([
        { date: '2026-10-03', pair: 'EUR-USD' }
      ]);
      expect(
        conversionsNeeded([{ ...achatEur, chartPrice: 163.4 }], 'USD')
      ).toEqual([]);
      expect(conversionsNeeded([achatEur], 'EUR')).toEqual([]);
    });

    it('retrouve l’opération du jour survolé', () => {
      expect(tradesOnDay([achatEur], pts, '2026-10-05')).toEqual([achatEur]);
      expect(tradesOnDay([achatEur], pts, '2026-10-02')).toEqual([]);
    });
  });

  describe('opérations insérées dans la courbe', () => {
    const pts = [
      { date: '2026-11-18', value: 90 },
      { date: '2026-11-19', value: 97.17 },
      { date: '2026-11-20', value: 88.91 }
    ];

    it('place les clôtures à 21 h UTC et revient à la date', () => {
      expect(closeTime('2026-11-19')).toBe(Date.UTC(2026, 10, 19, 21) / 1000);
      expect(dateOfTime(closeTime('2026-11-19'))).toBe('2026-11-19');
    });

    it('insère la dernière entrée / sortie à leur heure et à leur prix', () => {
      const vente: Trade = {
        at: '2026-11-19T17:11:10Z',
        currency: 'USD',
        date: '2026-11-19',
        price: 100.6,
        type: 'SELL'
      };
      const achat: Trade = {
        at: '2026-11-19T11:16:57Z',
        currency: 'USD',
        date: '2026-11-19',
        price: 83.01,
        type: 'BUY'
      };
      const { data, inserted } = seriesWithTrades(pts, [achat, vente], 'USD');

      expect(data.map(({ value }) => value)).toEqual([
        90, 83.01, 100.6, 97.17, 88.91
      ]);
      expect(inserted.map(({ trade }) => trade.type)).toEqual(['BUY', 'SELL']);
      expect(inserted.every(({ interpolated }) => !interpolated)).toBe(true);
      expect(inserted[0].time).toBe(Date.parse('2026-11-19T11:16:57Z') / 1000);
    });

    it('point et trait pointillé au même niveau (value)', () => {
      const achat: Trade = {
        at: '2026-11-19T11:16:57Z',
        currency: 'USD',
        date: '2026-11-19',
        price: 83.01,
        type: 'BUY'
      };
      const { data, inserted } = seriesWithTrades(pts, [achat], 'USD');

      expect(inserted[0].value).toBe(83.01);
      expect(
        data.find((point) => point.time === inserted[0].time)?.value
      ).toBe(inserted[0].value);
    });

    it('opération faite ailleurs : insérée à son prix converti', () => {
      const via: Trade = {
        at: '2026-11-19T09:00:00Z',
        chartPrice: 120,
        currency: 'EUR',
        date: '2026-11-19',
        price: 75,
        type: 'BUY',
        via: 'ABEC.DE'
      };
      const { data, inserted } = seriesWithTrades(pts, [via], 'USD');
      const t = Date.parse('2026-11-19T09:00:00Z') / 1000;

      expect(inserted).toEqual([
        { interpolated: false, time: t, trade: via, value: 120 }
      ]);
      expect(data.find((point) => point.time === t)?.value).toBe(120);
      expect(data).toHaveLength(4);
    });

    it('autre devise sans taux connu : posée sur la courbe (valeur interpolée)', () => {
      const via: Trade = {
        at: '2026-11-19T09:00:00Z',
        currency: 'EUR',
        date: '2026-11-19',
        price: 75,
        type: 'BUY',
        via: 'ABEC.DE'
      };
      const { data, inserted } = seriesWithTrades(pts, [via], 'USD');
      // 18/11 21 h (90) → 19/11 21 h (97,17) : à 09 h le 19/11, la moitié du chemin
      const t = Date.parse('2026-11-19T09:00:00Z') / 1000;

      expect(inserted[0].interpolated).toBe(true);
      expect(inserted[0].value).toBeCloseTo(93.585, 3);
      expect(data.find((point) => point.time === t)?.value).toBeCloseTo(
        93.585,
        3
      );
    });

    it('opération sans heure : insérée à son prix, à midi du jour coté', () => {
      const sansHeure: Trade = { date: '2026-11-19', price: 99, type: 'BUY' };
      const { data, inserted } = seriesWithTrades(pts, [sansHeure], 'USD');
      const midi = Date.UTC(2026, 10, 19, 12) / 1000;

      expect(inserted).toEqual([
        { interpolated: false, time: midi, trade: sansHeure, value: 99 }
      ]);
      expect(data.map(({ value }) => value)).toEqual([90, 99, 97.17, 88.91]);
    });

    it('opération sans heure ni taux : posée sur la clôture du jour', () => {
      const sansHeure: Trade = {
        currency: 'EUR',
        date: '2026-11-19',
        price: 75,
        type: 'BUY'
      };
      const { data, inserted } = seriesWithTrades(pts, [sansHeure], 'USD');

      expect(inserted).toEqual([
        {
          interpolated: true,
          time: closeTime('2026-11-19'),
          trade: sansHeure,
          value: 97.17
        }
      ]);
      expect(data).toHaveLength(3);
    });

    it('jamais deux valeurs au même instant', () => {
      const pile: Trade = {
        at: '2026-11-19T21:00:00Z',
        date: '2026-11-19',
        price: 99,
        type: 'BUY'
      };
      const times = seriesWithTrades(pts, [pile], 'USD').data.map(
        ({ time }) => time
      );

      expect(new Set(times).size).toBe(times.length);
    });
  });
});
