// bourse-custom : enregistrer un cours du jour (INTRADAY) seulement quand il a un sens.
import type { DataProviderResponse } from '@ghostfolio/common/interfaces';

/**
 * Faut-il enregistrer ce cours comme cours du jour ? Le week-end (UTC), un marché fermé renvoie la clôture
 * du vendredi : l'enregistrer créerait des points plats le samedi et le dimanche. Les cryptos (marché
 * « open ») cotent tous les jours.
 */
export function shouldStoreIntradayQuote(
  quote: Pick<DataProviderResponse, 'marketPrice' | 'marketState'> | undefined,
  now = new Date()
): boolean {
  if (!quote?.marketPrice) {
    return false;
  }

  const day = now.getUTCDay();
  const isWeekend = day === 0 || day === 6;

  return !isWeekend || quote.marketState === 'open';
}
