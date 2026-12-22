import { shouldStoreIntradayQuote } from './intraday-quote.helper';

describe('shouldStoreIntradayQuote (bourse-custom)', () => {
  const monday = new Date('2026-12-21T15:00:00Z');
  const saturday = new Date('2026-12-19T15:00:00Z');
  const sunday = new Date('2026-12-20T15:00:00Z');

  it('stores a weekday quote, open or closed market', () => {
    expect(
      shouldStoreIntradayQuote({ marketPrice: 10, marketState: 'open' }, monday)
    ).toBe(true);
    expect(
      shouldStoreIntradayQuote(
        { marketPrice: 10, marketState: 'closed' },
        monday
      )
    ).toBe(true);
  });

  it('skips a closed market on the weekend (Friday close)', () => {
    expect(
      shouldStoreIntradayQuote(
        { marketPrice: 10, marketState: 'closed' },
        saturday
      )
    ).toBe(false);
    expect(
      shouldStoreIntradayQuote(
        { marketPrice: 10, marketState: 'closed' },
        sunday
      )
    ).toBe(false);
  });

  it('keeps cryptocurrencies (always open) on the weekend', () => {
    expect(
      shouldStoreIntradayQuote(
        { marketPrice: 10, marketState: 'open' },
        saturday
      )
    ).toBe(true);
  });

  it('skips a missing price', () => {
    expect(shouldStoreIntradayQuote(undefined, monday)).toBe(false);
    expect(
      shouldStoreIntradayQuote({ marketPrice: 0, marketState: 'open' }, monday)
    ).toBe(false);
  });
});
