// bourse-custom : filtre « Top 500 mondial » (entreprises dont même l'objectif bas des analystes est élevé)
export interface ScreenerRules {
  /** Objectif le plus bas des analystes au moins à +X % du cours */
  lowPotentialMinPct: number;
  /** Nombre minimal d'analystes */
  minAnalysts: number;
  /** Note de consensus maximale (Yahoo : 1 = achat fort … 5 = vente) */
  recommendationMax: number;
  /** Taille de l'univers : les N premières capitalisations mondiales */
  size: number;
}

/** Une entreprise de l'univers, telle qu'analysée (données brutes) */
export interface ScreenerRawItem {
  country: string;
  currency?: string;
  name: string;
  numberOfAnalysts?: number;
  price?: number;
  rank: number;
  recommendationMean?: number;
  symbol: string;
  targetLow?: number;
  targetMedian?: number;
}

/** Une entreprise qui passe le filtre */
export interface ScreenerItem extends ScreenerRawItem {
  /** Écart objectif bas / cours (0,26 = +26 %) */
  lowPotential: number;
  medianPotential?: number;
}

export interface ScreenerStatus {
  done: number;
  error?: string;
  running: boolean;
  total: number;
}

export interface ScreenerResponse {
  items: ScreenerItem[];
  rules: ScreenerRules;
  /** Entreprises analysées / avec des données d'analystes exploitables */
  scanned: number;
  status: ScreenerStatus;
  updatedAt?: string;
  withData: number;
}
