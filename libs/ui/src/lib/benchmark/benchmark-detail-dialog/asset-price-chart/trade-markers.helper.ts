// Marqueurs d'opérations et périodes du graphique d'un actif (modification bourse-custom).
// Sans dépendance Angular ni graphique : testable seul. Dates au format AAAA-MM-JJ.
import { DATE_FORMAT } from '@ghostfolio/common/helper';

import { format } from 'date-fns';

import { PricePoint, rangeStart } from '../asset-stats.helper';

export interface Trade {
  date: string;
  /** Prix unitaire, dans la devise de l'actif */
  price: number;
  type: 'BUY' | 'SELL';
}

/** Marge tolérée (jours) avant de considérer qu'une période dépasse l'historique disponible */
const MARGE = 31;

/** Dernier achat et dernière vente, du plus ancien au plus récent. */
export function lastTrades(trades: Trade[]): Trade[] {
  const latest = (type: Trade['type']) => {
    return trades
      .filter((trade) => {
        return trade.type === type;
      })
      .reduce<Trade | undefined>((last, trade) => {
        return !last || trade.date > last.date ? trade : last;
      }, undefined);
  };

  return [latest('BUY'), latest('SELL')]
    .filter((trade): trade is Trade => {
      return !!trade;
    })
    .sort((a, b) => {
      return a.date.localeCompare(b.date);
    });
}

/** Date du point de la courbe où placer un marqueur : premier jour coté à la date de l'opération ou après. */
export function snapDate(
  points: PricePoint[],
  date: string
): string | undefined {
  if (points.length === 0 || date < points[0].date) {
    return undefined;
  }

  return (
    points.find((point) => {
      return point.date >= date;
    }) ?? points[points.length - 1]
  ).date;
}

/** La période couvre-t-elle des données ? « Tout » (0 jour) l'est toujours. */
export function isRangeAvailable(points: PricePoint[], days: number): boolean {
  if (days === 0) {
    return true;
  }

  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;

  if (!first || !last) {
    return false;
  }

  return rangeStart(last, days - MARGE)! >= first;
}

/**
 * Période affichée à l'ouverture : celle préférée (1 an) si elle montre la dernière entrée et la dernière
 * sortie, sinon la plus courte qui les montre (ou « Tout »).
 */
export function defaultRange(
  points: PricePoint[],
  trades: Trade[],
  ranges: number[],
  preferred = 365
): number {
  const last = points[points.length - 1]?.date;
  const oldest = lastTrades(trades)[0]?.date;

  if (!last || !oldest) {
    return preferred;
  }

  const covers = (days: number) => {
    return days === 0 || rangeStart(last, days)! <= oldest;
  };

  if (covers(preferred)) {
    return preferred;
  }

  return (
    [...ranges]
      .filter((days) => {
        return days > preferred;
      })
      .sort((a, b) => {
        return (a || Infinity) - (b || Infinity);
      })
      .find((days) => {
        return covers(days) && isRangeAvailable(points, days);
      }) ?? 0
  );
}

/** Opérations renvoyées par l'API (achats et ventes seulement) → opérations du graphique */
export function tradesFromActivities(
  activities: {
    date: Date | string;
    type: string;
    unitPrice: number;
    unitPriceInAssetProfileCurrency?: number;
  }[]
): Trade[] {
  return activities
    .filter(({ type }) => {
      return type === 'BUY' || type === 'SELL';
    })
    .map(({ date, type, unitPrice, unitPriceInAssetProfileCurrency }) => {
      return {
        date: format(new Date(date), DATE_FORMAT),
        price: unitPriceInAssetProfileCurrency ?? unitPrice,
        type: type as Trade['type']
      };
    });
}
