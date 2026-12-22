import {
  convertPoints,
  convertPurchase,
  convertTargetLines,
  convertTrades,
  rateOn
} from './currency-view.helper';

describe('affichage dans une autre devise (bourse-custom)', () => {
  // 1 USD = x EUR
  const rates = { '2026-12-01': 0.9, '2026-12-02': 0.8, '2026-12-04': 0.5 };

  it('prend le taux du jour, sinon le dernier connu avant, sinon le premier', () => {
    expect(rateOn(rates, '2026-12-02')).toBe(0.8);
    expect(rateOn(rates, '2026-12-03')).toBe(0.8);
    expect(rateOn(rates, '2026-11-15')).toBe(0.9);
    expect(rateOn(rates, '2027-01-01')).toBe(0.5);
    expect(rateOn({}, '2026-12-02')).toBeUndefined();
  });

  it('convertit chaque point au taux de son jour', () => {
    expect(
      convertPoints(
        [
          { date: '2026-12-01', value: 100 },
          { date: '2026-12-02', value: 100 },
          { date: '2026-12-03', value: 110 }
        ],
        rates
      )
    ).toEqual([
      { date: '2026-12-01', value: 90 },
      { date: '2026-12-02', value: 80 },
      { date: '2026-12-03', value: 88 }
    ]);
  });

  it('opérations : en USD → converties ; déjà en EUR → prix d’origine', () => {
    const [usd, eur, via] = convertTrades(
      [
        { currency: 'USD', date: '2026-12-02', price: 100, type: 'BUY' },
        {
          chartPrice: 120,
          currency: 'EUR',
          date: '2026-12-02',
          price: 95,
          type: 'SELL',
          via: '1YD.DE'
        },
        {
          chartPrice: 120,
          currency: 'GBP',
          date: '2026-12-02',
          price: 90,
          type: 'BUY',
          via: 'AVGO.L'
        }
      ],
      'USD',
      'EUR',
      rates
    );

    expect(usd.chartPrice).toBeCloseTo(80);
    expect(eur.chartPrice).toBeUndefined();
    expect(eur.price).toBe(95);
    // GBP converti en USD (120) puis en EUR
    expect(via.chartPrice).toBeCloseTo(96);
  });

  it('prix moyen au taux du premier achat, objectifs au dernier taux', () => {
    expect(convertPurchase({ date: '2026-12-01', price: 100 }, rates)).toEqual({
      date: '2026-12-01',
      price: 90
    });
    expect(convertPurchase(undefined, rates)).toBeUndefined();
    expect(
      convertTargetLines([{ color: '#000', label: 'x', value: 200 }], rates)
    ).toEqual([{ color: '#000', label: 'x', value: 100 }]);
  });
});
