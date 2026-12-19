// Marqueurs d'opérations et périodes du graphique d'un actif (modification bourse-custom).
// Sans dépendance Angular ni graphique : testable seul. Dates au format AAAA-MM-JJ.
import { DATE_FORMAT } from '@ghostfolio/common/helper';

import { format } from 'date-fns';

import { PricePoint, rangeStart } from '../asset-stats.helper';

export interface Trade {
  /** Date et heure exactes de l'opération (ISO), pour l'insérer dans la courbe */
  at?: string;
  /** Prix converti dans la devise du graphique (opération passée sur une cotation dans une autre devise) */
  chartPrice?: number;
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
  assetProfile?: {
    currency?: string;
    isin?: string | null;
    name?: string | null;
    symbol?: string;
  };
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
          at: new Date(date).toISOString(),
          currency: assetProfile?.currency,
          date: format(new Date(date), DATE_FORMAT),
          price: unitPriceInAssetProfileCurrency ?? unitPrice,
          type: type as Trade['type'],
          ...(via ? { via } : {})
        };
      }
    );
}

/** « Alphabet Inc. » → « alphabet » : nom de société sans casse, ponctuation ni forme juridique */
export function companyKey(name?: string | null): string {
  return (name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(
      /\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|sa|se|ag|nv|spa|ab|asa|oyj|group|holdings?|class [abc]|cl [abc])\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Même action cotée ailleurs : même ISIN ; à défaut d'ISIN, même nom de société */
function sameCompany(
  a: { isin?: string | null; name?: string | null },
  b: { isin?: string | null; name?: string | null }
): boolean {
  if (a.isin && b.isin) {
    return a.isin === b.isin;
  }

  const key = companyKey(a.name);

  return key.length > 0 && key === companyKey(b.name);
}

/**
 * Opérations à afficher sur la fiche d'un actif : les siennes ; à défaut, celles d'une autre cotation de la
 * même action (même ISIN, ou même nom de société si l'ISIN manque), par exemple ABEC.DE (Xetra, en euros)
 * sur la fiche de GOOG (Nasdaq).
 */
export function tradesForAsset(
  activities: ActivityLike[],
  asset: { isin?: string | null; name?: string | null; symbol: string }
): Trade[] {
  const own = activities.filter(({ assetProfile }) => {
    return assetProfile?.symbol === asset.symbol;
  });

  if (own.length > 0) {
    return tradesFromActivities(own);
  }

  return activities
    .filter(({ assetProfile }) => {
      return (
        !!assetProfile &&
        assetProfile.symbol !== asset.symbol &&
        sameCompany(assetProfile, asset)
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

/**
 * Prix où placer le point de l'opération sur le graphique (devise du graphique) : le prix réel ; s'il est
 * dans une autre devise, le prix converti au taux du jour ; à défaut de taux, le cours de la courbe ce jour-là.
 */
export function placementPrice(
  trade: Trade,
  points: PricePoint[],
  chartCurrency?: string
): number | undefined {
  if (trade.chartPrice !== undefined) {
    return trade.chartPrice;
  }

  if (!trade.currency || !chartCurrency || trade.currency === chartCurrency) {
    return trade.price;
  }

  return valueOnTradeDate(points, trade.date);
}

/** Dernière entrée / sortie placée sur ce jour de la courbe (survol du graphique) */
export function tradesOnDay(
  trades: Trade[],
  points: PricePoint[],
  day: string
): Trade[] {
  return lastTrades(trades).filter((trade) => {
    return snapDate(points, trade.date) === day;
  });
}

/** Paires de devises à convertir (« EUR-USD ») pour placer la dernière entrée / sortie au bon prix */
export function conversionsNeeded(
  trades: Trade[],
  chartCurrency?: string
): { date: string; pair: string }[] {
  if (!chartCurrency) {
    return [];
  }

  return lastTrades(trades)
    .filter(({ chartPrice, currency }) => {
      return (
        chartPrice === undefined && !!currency && currency !== chartCurrency
      );
    })
    .map(({ currency, date }) => {
      return { date, pair: `${currency}-${chartCurrency}` };
    });
}

/** Opération insérée dans la courbe : `value` = niveau du point (et de son trait pointillé) */
export interface InsertedTrade {
  /** Pas de prix exploitable : le point est sur la courbe, pas au prix de l'opération */
  interpolated: boolean;
  time: number;
  trade: Trade;
  value: number;
}

/** Heure (UTC) à laquelle une clôture est placée sur le graphique : 21 h, après la fermeture des marchés */
const HEURE_CLOTURE = 21;

/** « 2026-11-30 » → horodatage (secondes) de la clôture de ce jour */
export function closeTime(date: string): number {
  const [year, month, day] = date.split('-').map(Number);

  return Date.UTC(year, month - 1, day, HEURE_CLOTURE) / 1000;
}

/** Horodatage (secondes) → « 2026-11-30 » */
export function dateOfTime(time: number): string {
  return new Date(time * 1000).toISOString().slice(0, 10);
}

/** Heure (UTC) où placer une opération dont l'heure est inconnue : midi, en pleine séance */
const HEURE_SANS_HEURE = 12;

/**
 * Données de la courbe : les clôtures, plus la dernière entrée / sortie insérées au prix réel de l'opération,
 * pour que le point soit à la fois sur la ligne et sur son trait pointillé (clôture de la veille → achat à
 * 11 h 16 → clôture).
 * - prix réel : celui de l'opération sur cette cotation, ou converti dans la devise du graphique (opération
 *   « via » une autre cotation / devise) ;
 * - heure : celle de l'opération ; inconnue → midi du jour coté ;
 * - sans prix exploitable (taux de change pas encore connu) : sur la courbe à cet instant (`interpolated`).
 * `value` est la valeur insérée : le trait pointillé est tracé exactement à ce niveau.
 */
export function seriesWithTrades(
  points: PricePoint[],
  trades: Trade[],
  chartCurrency?: string
): {
  data: { time: number; value: number }[];
  inserted: InsertedTrade[];
} {
  const closes = points.map(({ date, value }) => {
    return { time: closeTime(date), value };
  });
  const data = [...closes];
  const inserted: InsertedTrade[] = [];
  const first = closes[0]?.time;
  const last = closes[closes.length - 1]?.time;

  /** Valeur de la courbe à l'instant `time` : interpolée entre les deux clôtures qui l'entourent */
  const curveAt = (time: number) => {
    const after = closes.findIndex((close) => {
      return close.time >= time;
    });

    if (after <= 0) {
      return closes[Math.max(after, 0)].value;
    }

    const a = closes[after - 1];
    const b = closes[after];

    return (
      a.value + ((b.value - a.value) * (time - a.time)) / (b.time - a.time)
    );
  };

  for (const trade of lastTrades(trades)) {
    if (first === undefined) {
      break;
    }

    const realPrice =
      trade.chartPrice ??
      (!trade.currency || !chartCurrency || trade.currency === chartCurrency
        ? trade.price
        : undefined);
    const exact = trade.at ? Math.floor(Date.parse(trade.at) / 1000) : NaN;
    let time: number;

    if (Number.isFinite(exact)) {
      if (exact < first - 86400 || exact > last + 7 * 86400) {
        continue; // hors de l'historique affiché
      }

      time = exact;
    } else {
      const day = snapDate(points, trade.date);

      if (!day) {
        continue;
      }

      if (realPrice === undefined) {
        // ni heure ni prix exploitable : sur la clôture du jour (rien à insérer)
        const closing = closeTime(day);

        inserted.push({
          interpolated: true,
          time: closing,
          trade,
          value: curveAt(closing)
        });
        continue;
      }

      time = closeTime(day) - (HEURE_CLOTURE - HEURE_SANS_HEURE) * 3600;
    }

    while (
      data.some((point) => {
        return point.time === time;
      })
    ) {
      time++; // jamais deux valeurs au même instant
    }

    const value = realPrice ?? curveAt(time);

    data.push({ time, value });
    inserted.push({
      interpolated: realPrice === undefined,
      time,
      trade,
      value
    });
  }

  data.sort((a, b) => {
    return a.time - b.time;
  });

  return { data, inserted };
}
