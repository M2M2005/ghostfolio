import { ExchangeRateDataService } from '@ghostfolio/api/services/exchange-rate-data/exchange-rate-data.service';

import { Injectable } from '@nestjs/common';

@Injectable()
export class ExchangeRatesService {
  public constructor(
    private readonly exchangeRateDataService: ExchangeRateDataService
  ) {}

  /** bourse-custom : taux jour par jour (jours sans cotation complétés avec le dernier taux connu) */
  public async getExchangeRatesSince({
    startDate,
    symbol
  }: {
    startDate: Date;
    symbol: string;
  }): Promise<{ [date: string]: number }> {
    const [currency1, currency2] = symbol.split('-');

    if (currency1 === currency2) {
      return {};
    }

    const ratesByCurrency =
      await this.exchangeRateDataService.getExchangeRatesByCurrency({
        startDate,
        currencies: [currency1],
        targetCurrency: currency2
      });

    return ratesByCurrency[`${currency1}${currency2}`] ?? {};
  }

  public async getExchangeRate({
    date,
    symbol
  }: {
    date: Date;
    symbol: string;
  }): Promise<number> {
    const [currency1, currency2] = symbol.split('-');

    return this.exchangeRateDataService.toCurrencyAtDate(
      1,
      currency1,
      currency2,
      date
    );
  }
}
