// bourse-custom : filtre « Top 500 mondial » — logique pure (lecture de l'univers, règles), testable seule.
import {
  ScreenerItem,
  ScreenerRawItem,
  ScreenerRules
} from '@ghostfolio/common/interfaces';

export const DEFAULT_SCREENER_RULES: ScreenerRules = {
  lowPotentialMinPct: 10,
  minAnalysts: 10,
  recommendationMax: 1.3,
  size: 500
};

/** Classement mondial par capitalisation (CSV public, symboles au format Yahoo) */
export const UNIVERSE_URL = 'https://companiesmarketcap.com/?download=csv';

export type UniverseItem = Pick<
  ScreenerRawItem,
  'country' | 'name' | 'rank' | 'symbol'
>;

/** « "1","Apple","AAPL","5026…","345.87","United States" » → les `size` premières entreprises */
export function parseUniverseCsv(csv: string, size: number): UniverseItem[] {
  const lines = csv
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((line) => {
      return line.trim().length > 0;
    });
  const cells = (line: string) => {
    return line.trim().replace(/^"|"$/g, '').split(/","/);
  };
  const header = cells(lines[0] ?? '').map((name) => {
    return name.toLowerCase();
  });
  const column = (name: string) => {
    return header.indexOf(name);
  };
  const [rank, name, symbol, country] = [
    column('rank'),
    column('name'),
    column('symbol'),
    column('country')
  ];

  if ([rank, name, symbol].some((index) => index < 0)) {
    throw new Error('Classement mondial illisible (colonnes inattendues)');
  }

  return lines
    .slice(1)
    .map((line) => {
      const row = cells(line);

      return {
        country: country >= 0 ? (row[country] ?? '') : '',
        name: row[name] ?? '',
        rank: Number(row[rank]),
        symbol: (row[symbol] ?? '').trim()
      };
    })
    .filter((item) => {
      return Number.isFinite(item.rank) && item.symbol.length > 0;
    })
    .sort((a, b) => {
      return a.rank - b.rank;
    })
    .slice(0, size);
}

/** Entreprises qui respectent les règles, de la meilleure à la moins bonne (objectif bas le plus haut) */
export function applyScreenerRules(
  items: ScreenerRawItem[],
  rules: ScreenerRules
): ScreenerItem[] {
  return items
    .filter(({ rank }) => {
      return rank <= rules.size;
    })
    .map(
      (
        item
      ): Omit<ScreenerItem, 'lowPotential'> & {
        lowPotential?: number;
      } => {
        const lowPotential =
          item.price && item.targetLow
            ? item.targetLow / item.price - 1
            : undefined;

        return {
          ...item,
          lowPotential,
          medianPotential:
            item.price && item.targetMedian
              ? item.targetMedian / item.price - 1
              : undefined
        };
      }
    )
    .filter((item): item is ScreenerItem => {
      return (
        item.lowPotential !== undefined &&
        item.lowPotential * 100 >= rules.lowPotentialMinPct &&
        item.recommendationMean !== undefined &&
        item.recommendationMean <= rules.recommendationMax &&
        (item.numberOfAnalysts ?? 0) >= rules.minAnalysts
      );
    })
    .sort((a, b) => {
      return b.lowPotential - a.lowPotential;
    });
}

/** Une analyse est exploitable si au moins la moitié des entreprises a des données d'analystes */
export function isUsableScan(items: ScreenerRawItem[]): boolean {
  const withData = items.filter(({ price, recommendationMean }) => {
    return !!price && !!recommendationMean;
  }).length;

  return items.length > 0 && withData >= items.length / 2;
}
