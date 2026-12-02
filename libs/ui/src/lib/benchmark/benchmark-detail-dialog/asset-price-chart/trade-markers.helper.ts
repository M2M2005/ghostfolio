// Marqueurs d'opérations et périodes du graphique d'un actif (modification bourse-custom).
// Sans dépendance Angular ni graphique : testable seul. Dates au format AAAA-MM-JJ.
import { DATE_FORMAT } from '@ghostfolio/common/helper';

import { format } from 'date-fns';

import { PricePoint, rangeStart } from '../asset-stats.helper';

export interface Trade {
  /** Devise du prix (celle de la cotation où l'opération a eu lieu) */
  currency?: string;
  date: string;
  /** Prix unitaire, dans la devise de l'actif */
  price: number;
  type: 'BUY' | 'SELL';
  /** Opération passée sur une autre cotation de la même action (ex. ABEC.DE pour GOOG) */
  via?: string;
}

/** Opération telle que renvoyée par l'API */
export interface ActivityLike {
  assetProfile?: { currency?: string; isin?: string | null; symbol?: string };
  date: Date | string;
  type: string;
  unitPrice: number;
  unitPriceInAssetProfileCurrency?: number;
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
  activities: ActivityLike[],
  via?: string
): Trade[] {
  return activities
    .filter(({ type }) => {
      return type === 'BUY' || type === 'SELL';
    })
    .map(
      ({
        assetProfile,
        date,
        type,
        unitPrice,
        unitPriceInAssetProfileCurrency
      }) => {
        return {
          currency: assetProfile?.currency,
          date: format(new Date(date), DATE_FORMAT),
          price: unitPriceInAssetProfileCurrency ?? unitPrice,
          type: type as Trade['type'],
          ...(via ? { via } : {})
        };
      }
    );
}

/**
 * Opérations à afficher sur la fiche d'un actif : les siennes ; à défaut, celles d'une autre cotation de la
 * même action (même code ISIN), par exemple ABEC.DE (Xetra, en euros) sur la fiche de GOOG (Nasdaq).
 */
export function tradesForAsset(
  activities: ActivityLike[],
  asset: { isin?: string | null; symbol: string }
): Trade[] {
  const own = activities.filter(({ assetProfile }) => {
    return assetProfile?.symbol === asset.symbol;
  });

  if (own.length > 0 || !asset.isin) {
    return tradesFromActivities(own);
  }

  return activities
    .filter(({ assetProfile }) => {
      return (
        assetProfile?.isin === asset.isin &&
        assetProfile?.symbol !== asset.symbol
      );
    })
    .flatMap((activity) => {
      return tradesFromActivities([activity], activity.assetProfile?.symbol);
    });
}

/** Cours de la courbe au jour où le marqueur est placé (pour comparer dans la même devise). */
export function valueOnTradeDate(
  points: PricePoint[],
  date: string
): number | undefined {
  const day = snapDate(points, date);

  return points.find((point) => {
    return point.date === day;
  })?.value;
}
