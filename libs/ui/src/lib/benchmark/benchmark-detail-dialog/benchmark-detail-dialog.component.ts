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
          this.purchase = {
            date: format(holding.dateOfFirstActivity, DATE_FORMAT),
            price: holding.averagePrice
          };
          this.changeDetectorRef.markForCheck();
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

        this.points = this.historicalDataItems;
        this.computeStats();

        this.targetLines = targetLines(
          this.data.analyst,
          assetProfile?.currency,
          this.data.locale
        );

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
        : `${value.toLocaleString(this.data.locale, { maximumFractionDigits: 2 })}${this.assetProfile?.currency ? ` ${this.assetProfile.currency}` : ''}`;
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

    this.trades = trades;
    this.changeDetectorRef.markForCheck();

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
        this.trades = trades.map((trade) => {
          const rate = rates.find((r) => {
            return (
              r?.date === trade.date &&
              r.pair === `${trade.currency}-${this.assetProfile?.currency}`
            );
          })?.rate;

          return rate ? { ...trade, chartPrice: trade.price * rate } : trade;
        });
        this.changeDetectorRef.markForCheck();
      });
  }
}
