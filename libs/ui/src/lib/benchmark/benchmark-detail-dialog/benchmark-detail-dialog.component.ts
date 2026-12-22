import { NUMERICAL_PRECISION_THRESHOLD_4_FIGURES } from '@ghostfolio/common/config';
import { DATE_FORMAT } from '@ghostfolio/common/helper';
import {
  AdminMarketDataDetails,
  LineChartItem
} from '@ghostfolio/common/interfaces';
import { GfDialogFooterComponent } from '@ghostfolio/ui/dialog-footer';
import { GfDialogHeaderComponent } from '@ghostfolio/ui/dialog-header';
import { DataService } from '@ghostfolio/ui/services';

import {
  CUSTOM_ELEMENTS_SCHEMA,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Inject,
  OnInit
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef
} from '@angular/material/dialog';
import { format } from 'date-fns';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { catchError, forkJoin, map, of } from 'rxjs';

import { consensusName } from '../analyst-columns.helper';
import {
  GfAssetPriceChartComponent,
  Purchase
} from './asset-price-chart/asset-price-chart.component';
import {
  ActivityLike,
  conversionsNeeded,
  Trade,
  tradesForAsset
} from './asset-price-chart/trade-markers.helper';
import {
  changeSince,
  changeYtd,
  PricePoint,
  range52w
} from './asset-stats.helper';
import {
  convertPoints,
  convertPurchase,
  convertTargetLines,
  convertTrades,
  Rates
} from './currency-view.helper';
import { BenchmarkDetailDialogParams } from './interfaces/interfaces';
import { TargetLine, targetLines } from './target-lines.helper';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column h-100' },
  imports: [
    GfDialogFooterComponent,
    GfDialogHeaderComponent,
    GfAssetPriceChartComponent,
    MatDialogModule,
    NgxSkeletonLoaderModule
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  selector: 'gf-benchmark-detail-dialog',
  styleUrls: ['./benchmark-detail-dialog.component.scss'],
  templateUrl: 'benchmark-detail-dialog.html'
})
export class GfBenchmarkDetailDialogComponent implements OnInit {
  public assetProfile?: AdminMarketDataDetails['assetProfile'];
  public historicalDataItems: LineChartItem[];
  public isLoading = true;
  public precision = 2;
  /** bourse-custom : cases de synthèse et achat */
  public purchase?: Purchase;
  public stats: { label: string; percent?: number; text?: string }[] = [];
  public points: PricePoint[] = [];
  public trades: Trade[] = [];

  private activities: ActivityLike[] = [];
  public targetLines: TargetLine[] = [];
  public value: number;

  /** bourse-custom : devise affichée (celle de l'actif, ou la devise de base, ex. EUR) */
  public displayCurrency?: string;
  public isLoadingRates = false;
  public ratesError = false;
  /** Données dans la devise de l'actif ; affichées telles quelles ou converties */
  private basePoints: PricePoint[] = [];
  private basePurchase?: Purchase;
  private baseTargetLines: TargetLine[] = [];
  private baseTrades: Trade[] = [];
  private rates?: Rates;

  /** Choix de devise proposé : actif en USD et devise de base en EUR, par exemple */
  public get currencyChoices(): string[] {
    const asset = this.assetProfile?.currency;
    const base = this.data.baseCurrency;

    return asset && base && asset !== base ? [asset, base] : [];
  }

  public constructor(
    private changeDetectorRef: ChangeDetectorRef,
    private dataService: DataService,
    private destroyRef: DestroyRef,
    public dialogRef: MatDialogRef<GfBenchmarkDetailDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: BenchmarkDetailDialogParams
  ) {}

  public ngOnInit() {
    this.dataService
      .fetchHoldingDetail({
        dataSource: this.data.dataSource,
        symbol: this.data.symbol
      })
      .pipe(
        catchError(() => {
          return of(undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((holding) => {
        if (
          holding?.quantity &&
          holding.averagePrice &&
          holding.dateOfFirstActivity
        ) {
          this.basePurchase = {
            date: format(holding.dateOfFirstActivity, DATE_FORMAT),
            price: holding.averagePrice
          };
          this.applyView();
        }
      });

    // bourse-custom : dernière entrée / sortie sur le graphique (toutes les opérations : celles d'une autre
    // cotation de la même action comptent aussi, ex. ABEC.DE sur la fiche de GOOG)
    this.dataService
      .fetchActivities({
        activityTypes: ['BUY', 'SELL'],
        sortColumn: 'date',
        sortDirection: 'desc',
        take: 1000
      })
      .pipe(
        catchError(() => {
          return of(undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        this.activities = response?.activities ?? [];
        this.updateTrades();
      });

    this.dataService
      .fetchAsset({
        dataSource: this.data.dataSource,
        symbol: this.data.symbol
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ assetProfile, marketData }) => {
        this.assetProfile = assetProfile;
        this.updateTrades();

        this.historicalDataItems = marketData.map(
          ({ date, marketPrice }, index) => {
            if (marketData.length - 1 === index) {
              this.value = marketPrice;
            }

            return {
              date: format(date, DATE_FORMAT),
              value: marketPrice
            };
          }
        );

        if (
          this.data.deviceType === 'mobile' &&
          this.value >= NUMERICAL_PRECISION_THRESHOLD_4_FIGURES
        ) {
          this.precision = 0;
        }

        this.basePoints = this.historicalDataItems;
        this.baseTargetLines = targetLines(
          this.data.analyst,
          assetProfile?.currency,
          this.data.locale
        );
        this.displayCurrency = assetProfile?.currency;
        this.applyView();

        this.isLoading = false;

        this.changeDetectorRef.markForCheck();
      });
  }

  private computeStats() {
    const analyst = this.data.analyst;
    const high52 = range52w(this.points);
    const money = (value?: number) => {
      return value === undefined
        ? '—'
        : `${value.toLocaleString(this.data.locale, { maximumFractionDigits: 2 })}${this.displayCurrency ? ` ${this.displayCurrency}` : ''}`;
    };

    this.stats = [
      { label: '1 mois', percent: changeSince(this.points, 30) },
      { label: '1 an', percent: changeSince(this.points, 365) },
      { label: 'Depuis le 1er janv.', percent: changeYtd(this.points) },
      { label: 'Plus haut 52 sem.', text: money(high52?.high) },
      { label: 'Plus bas 52 sem.', text: money(high52?.low) },
      ...(analyst?.numberOfAnalysts
        ? [
            {
              label: 'Analystes',
              text: `${analyst.numberOfAnalysts} · ${consensusName(analyst)}${
                analyst.recommendationMean
                  ? ` (${analyst.recommendationMean.toLocaleString(this.data.locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })})`
                  : ''
              }`
            }
          ]
        : [])
    ];
  }

  public formatPercent(value?: number) {
    return value === undefined
      ? '—'
      : `${value >= 0 ? '+' : ''}${(value * 100).toLocaleString(this.data.locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;
  }

  public percentClass(value?: number) {
    return value === undefined
      ? ''
      : value >= 0
        ? 'text-success'
        : 'text-danger';
  }

  /** bourse-custom : afficher la fiche dans une autre devise (taux du jour de chaque point) */
  public onCurrency(currency: string) {
    const asset = this.assetProfile?.currency;

    if (!asset || currency === this.displayCurrency) {
      return;
    }

    this.ratesError = false;

    if (currency === asset || this.rates) {
      this.displayCurrency = currency;
      this.applyView();

      return;
    }

    const from = this.basePoints[0]?.date;

    if (!from) {
      return;
    }

    this.isLoadingRates = true;
    this.changeDetectorRef.markForCheck();

    this.dataService
      .fetchExchangeRatesSince({ from, pair: `${asset}-${currency}` })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.isLoadingRates = false;
          this.ratesError = true;
          this.changeDetectorRef.markForCheck();
        },
        next: ({ rates }) => {
          this.isLoadingRates = false;

          if (Object.keys(rates ?? {}).length === 0) {
            this.ratesError = true;
          } else {
            this.rates = rates;
            this.displayCurrency = currency;
          }

          this.applyView();
        }
      });
  }

  /** Données affichées : celles de l'actif, ou converties dans la devise choisie */
  private applyView() {
    const asset = this.assetProfile?.currency;
    const converted =
      !!asset &&
      !!this.rates &&
      !!this.displayCurrency &&
      this.displayCurrency !== asset;

    if (converted) {
      this.points = convertPoints(this.basePoints, this.rates!);
      this.purchase = convertPurchase(this.basePurchase, this.rates!);
      this.targetLines = convertTargetLines(this.baseTargetLines, this.rates!);
      this.trades = convertTrades(
        this.baseTrades,
        asset!,
        this.displayCurrency!,
        this.rates!
      );
    } else {
      this.points = this.basePoints;
      this.purchase = this.basePurchase;
      this.targetLines = this.baseTargetLines;
      this.trades = this.baseTrades;
    }

    if (this.points.length > 0) {
      this.computeStats();
    }

    this.changeDetectorRef.markForCheck();
  }

  public onClose() {
    this.dialogRef.close();
  }

  private updateTrades() {
    const trades = tradesForAsset(this.activities, {
      isin: this.assetProfile?.isin,
      name: this.assetProfile?.name,
      symbol: this.data.symbol
    });
    const conversions = conversionsNeeded(trades, this.assetProfile?.currency);

    this.baseTrades = trades;
    this.applyView();

    if (conversions.length === 0) {
      return;
    }

    // opération sur une cotation dans une autre devise (ABEC.DE en EUR sur GOOG en USD) : prix converti au
    // taux du jour pour placer le point au bon niveau ; sans taux, le point reste sur la courbe
    forkJoin(
      conversions.map(({ date, pair }) => {
        return this.dataService.fetchExchangeRate({ date, pair }).pipe(
          map(({ marketPrice }) => {
            return { date, pair, rate: marketPrice };
          }),
          catchError(() => {
            return of(undefined);
          })
        );
      })
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rates) => {
        this.baseTrades = trades.map((trade) => {
          const rate = rates.find((r) => {
            return (
              r?.date === trade.date &&
              r.pair === `${trade.currency}-${this.assetProfile?.currency}`
            );
          })?.rate;

          return rate ? { ...trade, chartPrice: trade.price * rate } : trade;
        });
        this.applyView();
      });
  }
}
