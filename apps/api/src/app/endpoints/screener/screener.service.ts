// bourse-custom : filtre « Top 500 mondial » — analyse chaque matin des plus grosses capitalisations et
// sélection de celles dont même l'objectif le plus bas des analystes est élevé (règles modifiables).
import { YahooFinanceService } from '@ghostfolio/api/services/data-provider/yahoo-finance/yahoo-finance.service';
import { PropertyService } from '@ghostfolio/api/services/property/property.service';
import {
  PROPERTY_BOURSE_SCREENER_RULES,
  PROPERTY_BOURSE_SCREENER_SNAPSHOT
} from '@ghostfolio/common/config';
import { UpdateScreenerRulesDto } from '@ghostfolio/common/dtos';
import {
  ScreenerRawItem,
  ScreenerResponse,
  ScreenerRules,
  ScreenerStatus
} from '@ghostfolio/common/interfaces';

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import {
  applyScreenerRules,
  DEFAULT_SCREENER_RULES,
  isUsableScan,
  parseUniverseCsv,
  UNIVERSE_URL
} from './screener.helper';

interface Snapshot {
  items: ScreenerRawItem[];
  updatedAt: string;
}

/** Pause entre deux symboles : 500 symboles ≈ 3 à 4 minutes, sans se faire bloquer par Yahoo */
const PAUSE_MS = 250;

@Injectable()
export class ScreenerService {
  private readonly logger = new Logger(ScreenerService.name);
  private status: ScreenerStatus = { done: 0, running: false, total: 0 };

  public constructor(
    private readonly propertyService: PropertyService,
    private readonly yahooFinanceService: YahooFinanceService
  ) {}

  /** Chaque jour de semaine à 7 h (heure de Paris), avant l'ouverture des marchés européens */
  @Cron('0 7 * * 1-5', { timeZone: 'Europe/Paris' })
  public async runEveryWeekdayMorning() {
    this.refresh();
  }

  public async getResponse(): Promise<ScreenerResponse> {
    const rules = await this.getRules();
    const snapshot = await this.propertyService.getByKey<Snapshot>(
      PROPERTY_BOURSE_SCREENER_SNAPSHOT
    );
    const scanned = (snapshot?.items ?? []).filter(({ rank }) => {
      return rank <= rules.size;
    });

    return {
      rules,
      items: applyScreenerRules(scanned, rules),
      scanned: scanned.length,
      status: { ...this.status },
      updatedAt: snapshot?.updatedAt,
      withData: scanned.filter(({ price, recommendationMean }) => {
        return !!price && !!recommendationMean;
      }).length
    };
  }

  public async getRules(): Promise<ScreenerRules> {
    const stored = await this.propertyService.getByKey<Partial<ScreenerRules>>(
      PROPERTY_BOURSE_SCREENER_RULES
    );

    return { ...DEFAULT_SCREENER_RULES, ...(stored ?? {}) };
  }

  public async updateRules(
    changes: UpdateScreenerRulesDto
  ): Promise<ScreenerRules> {
    const rules = { ...(await this.getRules()), ...changes };

    await this.propertyService.put({
      key: PROPERTY_BOURSE_SCREENER_RULES,
      value: JSON.stringify(rules)
    });

    return rules;
  }

  /** Lance une nouvelle analyse en arrière-plan ; false si une analyse est déjà en cours */
  public refresh(): boolean {
    if (this.status.running) {
      return false;
    }

    this.status = { done: 0, running: true, total: 0 };
    void this.scan();

    return true;
  }

  private async scan() {
    try {
      const { size } = await this.getRules();
      const response = await fetch(UNIVERSE_URL, {
        headers: { 'User-Agent': 'Mozilla/5.0 (bourse-custom screener)' }
      });

      if (!response.ok) {
        throw new Error(`classement mondial indisponible (${response.status})`);
      }

      const universe = parseUniverseCsv(await response.text(), size);
      const items: ScreenerRawItem[] = [];

      this.status.total = universe.length;

      for (const company of universe) {
        const quote = await this.yahooFinanceService.getScreenerQuote(
          company.symbol
        );

        items.push({
          ...company,
          currency: quote?.currency,
          numberOfAnalysts: quote?.analyst?.numberOfAnalysts,
          price: quote?.price,
          recommendationMean: quote?.analyst?.recommendationMean,
          targetLow: quote?.analyst?.targetLow,
          targetMedian: quote?.analyst?.targetMedian
        });
        this.status.done++;

        await new Promise((resolve) => {
          setTimeout(resolve, PAUSE_MS);
        });
      }

      if (!isUsableScan(items)) {
        throw new Error(
          'données incomplètes (Yahoo indisponible ?) : liste précédente conservée'
        );
      }

      await this.propertyService.put({
        key: PROPERTY_BOURSE_SCREENER_SNAPSHOT,
        value: JSON.stringify({ items, updatedAt: new Date().toISOString() })
      });
      this.logger.log(`Top ${universe.length} analysé`);
    } catch (error) {
      this.status.error =
        error instanceof Error ? error.message : String(error);
      this.logger.warn(`Analyse du Top 500 en échec : ${this.status.error}`);
    } finally {
      this.status.running = false;
    }
  }
}
