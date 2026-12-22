// Affichage de la fiche d'un actif dans une autre devise (modification bourse-custom) : par exemple Broadcom
// (USD) en EUR, pour comparer avec Trade Republic. Chaque point est converti au taux de son jour.
// Sans dépendance Angular : testable seul. Dates au format AAAA-MM-JJ.
import type { Purchase } from './asset-price-chart/asset-price-chart.component';
import type { Trade } from './asset-price-chart/trade-markers.helper';
import type { PricePoint } from './asset-stats.helper';
import type { TargetLine } from './target-lines.helper';

/** Taux jour par jour : { AAAA-MM-JJ: taux } (1 unité de la devise de l'actif = taux unités affichées) */
export type Rates = Record<string, number>;

/** Taux du jour, sinon le dernier connu avant ; avant le premier taux connu : le premier. */
export function rateOn(rates: Rates, date: string): number | undefined {
  const dates = Object.keys(rates).sort();

  if (dates.length === 0) {
    return undefined;
  }

  let found: string | undefined;

  for (const day of dates) {
    if (day > date) {
      break;
    }

    found = day;
  }

  return rates[found ?? dates[0]];
}

export function convertPoints(
  points: PricePoint[],
  rates: Rates
): PricePoint[] {
  return points.map(({ date, value }) => {
    return { date, value: value * (rateOn(rates, date) ?? 1) };
  });
}

/**
 * Opérations dans la devise affichée : prix converti au taux du jour de l'opération (`chartPrice`), ou prix
 * d'origine si l'opération a eu lieu dans la devise affichée (ex. achat en EUR via une cotation européenne).
 */
export function convertTrades(
  trades: Trade[],
  assetCurrency: string,
  displayCurrency: string,
  rates: Rates
): Trade[] {
  return trades.map((trade) => {
    if (trade.currency === displayCurrency) {
      return { ...trade, chartPrice: undefined };
    }

    const priceInAssetCurrency =
      trade.chartPrice ??
      (!trade.currency || trade.currency === assetCurrency
        ? trade.price
        : undefined);
    const rate = rateOn(rates, trade.date);

    if (priceInAssetCurrency === undefined || rate === undefined) {
      return trade;
    }

    return {
      ...trade,
      chartPrice: priceInAssetCurrency * rate,
      currency: trade.currency ?? assetCurrency
    };
  });
}

/** Prix moyen : converti au taux du premier achat (approximation : les achats ont pu se faire à d'autres taux). */
export function convertPurchase(
  purchase: Purchase | undefined,
  rates: Rates
): Purchase | undefined {
  if (!purchase) {
    return undefined;
  }

  return {
    ...purchase,
    price: purchase.price * (rateOn(rates, purchase.date) ?? 1)
  };
}

/** Objectifs d'analystes : convertis au dernier taux connu. */
export function convertTargetLines(
  lines: TargetLine[],
  rates: Rates
): TargetLine[] {
  const latest = Object.keys(rates).sort().pop();
  const rate = latest ? rates[latest] : 1;

  return lines.map((line) => {
    return { ...line, value: line.value * rate };
  });
}
