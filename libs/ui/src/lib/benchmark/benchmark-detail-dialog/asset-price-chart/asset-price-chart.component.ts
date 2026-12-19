// Graphique du cours d'un actif face aux objectifs des analystes (modification bourse-custom).
// Même moteur et même style que « Performance depuis l'achat » (Lightweight Charts 4.2.0).
import { getLocale } from '@ghostfolio/common/helper';
import { ColorScheme } from '@ghostfolio/common/types';

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  type ElementRef,
  inject,
  input,
  OnChanges,
  OnDestroy,
  viewChild
} from '@angular/core';
import {
  createChart,
  IChartApi,
  ISeriesApi,
  LineStyle,
  MouseEventParams,
  Time,
  UTCTimestamp
} from 'lightweight-charts';

import { gap, PricePoint, rangeStart } from '../asset-stats.helper';
import { TargetLine } from '../target-lines.helper';
import {
  defaultRange,
  isRangeAvailable,
  lastTrades,
  closeTime,
  dateOfTime,
  placementPrice,
  seriesWithTrades,
  Trade,
  tradesOnDay
} from './trade-markers.helper';

export type { Trade } from './trade-markers.helper';

export interface Purchase {
  date: string;
  price: number;
}

const RANGES = [
  { days: 30, label: '1 M' },
  { days: 91, label: '3 M' },
  { days: 182, label: '6 M' },
  { days: 365, label: '1 A' },
  { days: 1826, label: '5 A' },
  { days: 3652, label: '10 A' },
  { days: 0, label: 'Tout' }
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'gf-asset-price-chart',
  styleUrls: ['./asset-price-chart.component.scss'],
  templateUrl: './asset-price-chart.component.html'
})
export class GfAssetPriceChartComponent implements OnChanges, OnDestroy {
  public readonly colorScheme = input<ColorScheme>();
  public readonly currency = input<string>();
  public readonly locale = input(getLocale(), {
    transform: (value?: string) => {
      return value ?? getLocale();
    }
  });
  public readonly points = input<PricePoint[]>([]);
  public readonly purchase = input<Purchase>();
  public readonly targetLines = input<TargetLine[]>([]);
  /** Opérations sur l'actif : la dernière entrée et la dernière sortie sont marquées sur la courbe */
  public readonly trades = input<Trade[]>([]);

  protected legendDate = '';
  protected legendGaps: { color: string; label: string; value?: number }[] = [];
  protected legendPrice?: number;
  /** Opération du jour survolé (« ▲ Acheté ce jour à … ») */
  protected legendDay: { label: string; type: Trade['type'] }[] = [];
  protected legendTrades: { label: string; type: Trade['type'] }[] = [];
  protected range = 365;
  protected readonly ranges = RANGES;

  /** Période choisie à la main : on ne la remplace plus par la période par défaut */
  private rangeChosen = false;
  /** Opérations insérées dans la courbe, à leur horodatage (secondes) */
  private inserted: { interpolated: boolean; time: number; trade: Trade }[] =
    [];

  private chart?: IChartApi;
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly chartContainer =
    viewChild<ElementRef<HTMLDivElement>>('chartContainer');
  private series?: ISeriesApi<'Area'>;

  public ngOnChanges() {
    setTimeout(() => {
      this.initialize();
    });
  }

  public ngOnDestroy() {
    this.chart?.remove();
  }

  protected formatGap(value?: number): string {
    if (value === undefined) {
      return '—';
    }

    return `${value >= 0 ? '+' : ''}${(value * 100).toLocaleString(
      this.locale(),
      {
        maximumFractionDigits: 0
      }
    )} %`;
  }

  protected formatPrice(value?: number): string {
    if (value === undefined) {
      return '—';
    }

    return `${value.toLocaleString(this.locale(), {
      maximumFractionDigits: 2,
      minimumFractionDigits: 2
    })}${this.currency() ? ` ${this.currency()}` : ''}`;
  }

  protected gapClass(value?: number): string {
    if (value === undefined) {
      return '';
    }

    return value >= 0 ? 'text-success' : 'text-danger';
  }

  protected isAvailable(days: number): boolean {
    return isRangeAvailable(this.points(), days);
  }

  protected rangeTitle(days: number): string {
    const first = this.points()[0]?.date;

    return this.isAvailable(days) || !first
      ? ''
      : `Historique disponible depuis le ${this.formatDate(first)}`;
  }

  protected chooseRange(days: number) {
    this.rangeChosen = true;
    this.onRange(days);
  }

  protected onRange(days: number) {
    this.range = days;
    const points = this.points();
    const last = points[points.length - 1]?.date;

    if (!this.chart || !last) {
      return;
    }

    const from = rangeStart(last, days);

    if (!from || from <= points[0].date) {
      this.chart.timeScale().fitContent();
    } else {
      this.chart.timeScale().setVisibleRange({
        from: closeTime(from) as UTCTimestamp,
        to: closeTime(last) as UTCTimestamp
      });
    }
  }

  private isDark(): boolean {
    const scheme = this.colorScheme();

    if (scheme) {
      return scheme === 'DARK';
    }

    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  }

  private initialize() {
    this.chart?.remove();
    this.chart = undefined;

    const points = this.points();
    const container = this.chartContainer()?.nativeElement;

    this.updateLegend();

    if (!container || points.length === 0) {
      return;
    }

    const dark = this.isDark();
    const accent = dark ? '#3987e5' : '#2a78d6';
    const text = dark ? '#e8ecf1' : '#0f1720';
    const muted = dark ? '#9aa4b0' : '#5a6573';
    const grid = dark ? 'rgba(232, 236, 241, 0.06)' : 'rgba(15, 23, 32, 0.06)';
    const purchase = this.purchase();
    // seul le prix d'achat reste toujours visible ; les objectifs peuvent sortir du cadre (zoom sur la courbe)
    const levels = purchase ? [purchase.price] : [];

    this.chart = createChart(container, {
      autoSize: true,
      // réticule en pointillés fins jusqu'aux axes
      crosshair: {
        horzLine: {
          color: muted,
          labelBackgroundColor: text,
          style: LineStyle.Dotted,
          width: 1
        },
        vertLine: {
          color: muted,
          labelBackgroundColor: text,
          style: LineStyle.Dotted,
          width: 1
        }
      },
      grid: { horzLines: { color: grid }, vertLines: { visible: false } },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true
      },
      layout: {
        background: { color: 'transparent' },
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 12,
        textColor: muted
      },
      localization: {
        dateFormat: 'dd/MM/yyyy',
        locale: this.locale(),
        // étiquette du curseur : la date ; l'heure en plus sur une opération insérée dans la courbe
        timeFormatter: (time: Time) => {
          const trade = this.insertedAt(time as number);

          return `${this.formatShortDate(dateOfTime(time as number), true)}${
            trade ? ` ${this.formatHour(trade.at)}` : ''
          }`;
        },
        priceFormatter: (value: number) => {
          return value.toLocaleString(this.locale(), {
            maximumFractionDigits: 2,
            minimumFractionDigits: 2
          });
        }
      },
      rightPriceScale: { borderVisible: false },
      // 10 ans ≈ 2 500 séances (3 650 jours pour le bitcoin) : sous l'écart minimal par défaut
      // (0,5 px par point), la bibliothèque refuse de dézoomer au-delà de ~5 ans (« 10 A » = « 5 A »)
      timeScale: { borderVisible: false, minBarSpacing: 0.05 }
    });

    this.series = this.chart.addAreaSeries({
      autoscaleInfoProvider: (original: () => any) => {
        const res = original();

        if (!res || levels.length === 0) {
          return res;
        }

        return {
          ...res,
          priceRange: {
            maxValue: Math.max(res.priceRange.maxValue, ...levels),
            minValue: Math.min(res.priceRange.minValue, ...levels)
          }
        };
      },
      bottomColor: dark ? 'rgba(57, 135, 229, 0)' : 'rgba(42, 120, 214, 0)',
      crosshairMarkerBorderColor: dark ? '#151b23' : '#ffffff',
      crosshairMarkerBorderWidth: 2,
      crosshairMarkerRadius: 4,
      lineColor: accent,
      lineWidth: 2,
      // cours actuel : trait pointillé sur toute la largeur + étiquette sur l'axe
      priceLineColor: accent,
      priceLineStyle: LineStyle.Dotted,
      priceLineVisible: true,
      priceLineWidth: 1,
      topColor: dark ? 'rgba(57, 135, 229, 0.22)' : 'rgba(42, 120, 214, 0.16)'
    });
    // dernière entrée (▲) et dernière sortie (▼) ; sans opérations connues : le premier achat au prix moyen
    const known = this.trades().length > 0;
    const trades: Trade[] = known
      ? this.trades()
      : purchase
        ? [{ date: purchase.date, price: purchase.price, type: 'BUY' }]
        : [];
    // toutes posées sur la ligne, à leur heure : à leur prix si l'opération a eu lieu sur cette cotation,
    // sinon à la valeur de la courbe à cet instant (pas de faux cours) ; trait pointillé au prix réel
    const { data, inserted } = seriesWithTrades(
      points,
      trades,
      this.currency()
    );

    this.inserted = inserted;
    this.series.setData(
      data.map(({ time, value }) => {
        return { time: time as UTCTimestamp, value };
      })
    );

    for (const line of this.targetLines()) {
      this.series.createPriceLine({
        axisLabelVisible: true,
        color: line.color,
        lineStyle: LineStyle.Dashed,
        lineWidth: 1,
        price: line.value
      });
    }

    if (purchase) {
      this.series.createPriceLine({
        axisLabelVisible: true,
        color: muted,
        lineStyle: LineStyle.Dotted,
        lineWidth: 1,
        price: purchase.price
      });
    }

    const colorOf = (trade: Trade) => {
      return trade.type === 'BUY'
        ? dark
          ? '#2fbf71'
          : '#0c8a4f'
        : dark
          ? '#ef5d5d'
          : '#cf3a3a';
    };

    this.series.setMarkers(
      inserted
        .flatMap(({ time, trade }) => {
          const buy = trade.type === 'BUY';

          return [
            // marqueurs discrets : petite flèche colorée, sans texte (le détail est dans la légende)
            {
              color: colorOf(trade),
              position: buy ? ('belowBar' as const) : ('aboveBar' as const),
              shape: buy ? ('arrowUp' as const) : ('arrowDown' as const),
              size: 0.5,
              time: time as UTCTimestamp
            },
            {
              color: colorOf(trade),
              position: 'inBar' as const,
              shape: 'circle' as const,
              size: 0.6,
              time: time as UTCTimestamp
            }
          ];
        })
        .sort((a, b) => {
          return (a.time as number) - (b.time as number);
        })
    );

    for (const { interpolated, trade } of known ? inserted : []) {
      const price = interpolated
        ? placementPrice(trade, points, this.currency())
        : trade.price;

      if (price !== undefined) {
        levels.push(price); // le trait reste dans le cadre (comme le prix moyen)
        this.series.createPriceLine({
          axisLabelVisible: true,
          color: colorOf(trade),
          lineStyle: LineStyle.Dotted,
          lineWidth: 1,
          price
        });
      }
    }

    this.chart.subscribeCrosshairMove((param: MouseEventParams) => {
      const time = param.time as number | undefined;
      const value = time
        ? (param.seriesData.get(this.series!) as { value?: number } | undefined)
            ?.value
        : undefined;

      this.updateLegend(
        time ? dateOfTime(time) : undefined,
        value,
        time ? this.insertedAt(time) : undefined
      );
    });

    if (!this.rangeChosen) {
      this.range = defaultRange(
        points,
        this.trades(),
        RANGES.map(({ days }) => {
          return days;
        })
      );
    }

    this.onRange(this.range);
  }

  private updateLegend(date?: string, price?: number, hovered?: Trade) {
    const points = this.points();
    const last = points[points.length - 1];

    if (!date || price === undefined) {
      date = last?.date;
      price = last?.value;
      this.legendDate = date ? `Au ${this.formatDate(date)}` : '';
    } else {
      this.legendDate = `Le ${this.formatDate(date)}`;
    }

    this.legendPrice = price;
    this.legendGaps = [
      ...this.targetLines().map(({ color, label, value }) => {
        return {
          color,
          label: `→ ${label.split(' · ')[0].toLowerCase()}`,
          value: gap(price, value)
        };
      }),
      ...(this.purchase()
        ? [
            {
              color: '',
              label: 'vs mon prix moyen',
              value:
                price === undefined
                  ? undefined
                  : price / this.purchase()!.price - 1
            }
          ]
        : [])
    ];
    this.legendTrades = lastTrades(this.trades())
      .reverse()
      .map((trade) => {
        // écart mesuré dans la devise du graphique, même si l'opération a eu lieu sur une autre cotation
        const reference = placementPrice(trade, points, this.currency());

        // compact : « Achat 03/10/26 · 150,00 EUR (+5 %) »
        return {
          label: `${trade.type === 'BUY' ? 'Achat' : 'Vente'} ${this.formatShortDate(
            trade.date,
            true
          )} · ${this.tradeAmount(trade)}${
            price === undefined || !reference
              ? ''
              : ` (${this.formatGap(price / reference - 1)})`
          }`,
          type: trade.type
        };
      });
    if (hovered) {
      // curseur sur l'opération elle-même : son heure et son prix
      this.legendDay = [
        {
          label: `${hovered.type === 'BUY' ? 'Acheté' : 'Vendu'} à ${this.tradeAmount(hovered)}${
            hovered.at ? ` à ${this.formatHour(hovered.at)}` : ''
          }`,
          type: hovered.type
        }
      ];
    } else {
      this.legendDay =
        date === undefined || !this.legendDate.startsWith('Le ')
          ? []
          : tradesOnDay(this.trades(), points, date).map((trade) => {
              return {
                label: `${trade.type === 'BUY' ? 'Acheté' : 'Vendu'} ce jour à ${this.tradeAmount(trade)}`,
                type: trade.type
              };
            });
    }
    this.changeDetectorRef.markForCheck();
  }

  /** « 150,00 EUR (via ABEC.DE) » ; converti : « 163,40 USD (150,00 EUR via ABEC.DE) » */
  private tradeAmount({ chartPrice, currency, price, via }: Trade): string {
    const amount = (value: number, unit?: string) => {
      return `${value.toLocaleString(this.locale(), {
        maximumFractionDigits: 2,
        minimumFractionDigits: 2
      })} ${unit ?? ''}`.trim();
    };
    const original = amount(price, currency ?? this.currency());

    if (chartPrice !== undefined) {
      return `${amount(chartPrice, this.currency())} (${original}${via ? ` via ${via}` : ''})`;
    }

    return `${original}${via ? ` (via ${via})` : ''}`;
  }

  /** Opération insérée dans la courbe à cet horodatage */
  private insertedAt(time: number): Trade | undefined {
    return this.inserted.find((item) => {
      return item.time === time;
    })?.trade;
  }

  /** « 11 h 16 » (heure locale) */
  private formatHour(at?: string): string {
    if (!at) {
      return '';
    }

    return new Date(at)
      .toLocaleTimeString(this.locale(), { hour: '2-digit', minute: '2-digit' })
      .replace(':', ' h ');
  }

  /** « 03/10 » ou « 03/10/2026 » */
  private formatShortDate(date: string, withYear = false): string {
    const [year, month, day] = date.split('-');

    return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
  }

  private formatDate(date: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString(this.locale(), {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
      weekday: 'short',
      year: 'numeric'
    });
  }
}
