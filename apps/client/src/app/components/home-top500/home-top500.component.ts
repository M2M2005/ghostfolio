// bourse-custom : onglet « Top 500 » — grandes capitalisations mondiales dont même l'objectif le plus bas des
// analystes est élevé. Analyse chaque matin à 7 h (API /screener) ; règles modifiables, actualisation à la main.
import { UserService } from '@ghostfolio/client/services/user/user.service';
import { DEFAULT_LOCALE } from '@ghostfolio/common/config';
import {
  ScreenerItem,
  ScreenerResponse,
  ScreenerRules
} from '@ghostfolio/common/interfaces';
import { hasPermission, permissions } from '@ghostfolio/common/permissions';
import { DataSource } from '@ghostfolio/prisma/enums';
import { heatClass } from '@ghostfolio/ui/benchmark/analyst-columns.helper';
import { DataService } from '@ghostfolio/ui/services';

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline, optionsOutline, refreshOutline } from 'ionicons/icons';
import { filter } from 'rxjs';

/** Pendant une analyse, on relit l'avancement toutes les 4 s */
const SUIVI_MS = 4000;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
  imports: [FormsModule, IonIcon, MatButtonModule],
  selector: 'gf-home-top500',
  styleUrls: ['./home-top500.scss'],
  templateUrl: './home-top500.html'
})
export class GfHomeTop500Component implements OnInit {
  protected readonly heatClass = heatClass;

  /** Symboles en cours d'ajout à la liste de suivi / déjà suivis ; erreur du dernier ajout */
  protected readonly adding = signal<ReadonlySet<string>>(new Set());
  protected readonly addError = signal<string | undefined>(undefined);
  protected readonly canEdit = signal(false);
  protected readonly watched = signal<ReadonlySet<string>>(new Set());
  protected readonly draft = signal<ScreenerRules | undefined>(undefined);
  protected readonly loading = signal(true);
  protected readonly response = signal<ScreenerResponse | undefined>(undefined);

  private locale = DEFAULT_LOCALE;
  private suivi?: ReturnType<typeof setTimeout>;

  private readonly dataService = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userService = inject(UserService);

  public constructor() {
    addIcons({ addOutline, optionsOutline, refreshOutline });
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.suivi);
    });
  }

  public ngOnInit() {
    this.userService.stateChanged
      .pipe(
        filter((state) => !!state?.user),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ user }) => {
        this.locale = user.settings?.locale ?? DEFAULT_LOCALE;
        this.canEdit.set(
          hasPermission(user.permissions, permissions.createWatchlistItem)
        );
      });

    this.load();
    this.loadWatchlist();
  }

  /** Ajoute l'entreprise à la liste de suivi (Ghostfolio crée sa fiche et télécharge son historique) */
  protected onWatch(item: ScreenerItem) {
    this.addError.set(undefined);
    this.adding.set(new Set([...this.adding(), item.symbol]));
    this.dataService
      .postWatchlistItem({ dataSource: DataSource.YAHOO, symbol: item.symbol })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.adding.set(this.without(this.adding(), item.symbol));
          this.addError.set(
            `Impossible d'ajouter ${item.name} (${item.symbol}) à la liste de suivi.`
          );
        },
        next: () => {
          this.adding.set(this.without(this.adding(), item.symbol));
          this.watched.set(new Set([...this.watched(), item.symbol]));
        }
      });
  }

  /** « Achat+ » (≤ 1,5), « Achat » (≤ 2,5)… : même échelle que Yahoo */
  protected consensus(mean?: number): string {
    if (!mean) {
      return '';
    }

    const label =
      mean <= 1.5
        ? 'Achat+'
        : mean <= 2.5
          ? 'Achat'
          : mean <= 3.5
            ? 'Neutre'
            : 'Vente';

    return `${label} · ${this.number(mean, 2)}`;
  }

  protected number(value?: number, digits = 2): string {
    return value === undefined
      ? '—'
      : value.toLocaleString(this.locale, {
          maximumFractionDigits: digits,
          minimumFractionDigits: digits
        });
  }

  protected percent(value?: number): string {
    return value === undefined
      ? '—'
      : `${value >= 0 ? '+' : ''}${Math.round(value * 100)} %`;
  }

  protected price(item: ScreenerItem): string {
    return `${this.number(item.price)} ${item.currency ?? ''}`.trim();
  }

  protected updatedAt(): string {
    const date = this.response()?.updatedAt;

    return date
      ? new Date(date).toLocaleString(this.locale, {
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          month: 'long',
          weekday: 'long'
        })
      : '';
  }

  protected yahooUrl(symbol: string): string {
    return `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`;
  }

  protected onEditRules() {
    const rules = this.response()?.rules;

    this.draft.set(this.draft() || !rules ? undefined : { ...rules });
  }

  protected onSaveRules() {
    const rules = this.draft();

    if (!rules) {
      return;
    }

    this.dataService
      .putScreenerRules(rules)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.draft.set(undefined);
        // les règles s'appliquent tout de suite à la dernière analyse ; un univers plus grand demande
        // une nouvelle analyse
        this.load(rules.size > (this.response()?.scanned ?? 0));
      });
  }

  protected onRefresh() {
    this.dataService
      .postScreenerRefresh()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.load();
      });
  }

  protected setDraft(key: keyof ScreenerRules, value: number) {
    const draft = this.draft();

    if (draft) {
      this.draft.set({ ...draft, [key]: Number(value) });
    }
  }

  private loadWatchlist() {
    this.dataService
      .fetchWatchlist()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ watchlist }) => {
        this.watched.set(
          new Set(
            watchlist.map(({ symbol }) => {
              return symbol;
            })
          )
        );
      });
  }

  private without(set: ReadonlySet<string>, value: string) {
    return new Set([...set].filter((item) => item !== value));
  }

  private load(thenRefresh = false) {
    clearTimeout(this.suivi);
    this.dataService
      .fetchScreener()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.response.set(response);
        this.loading.set(false);

        if (thenRefresh && !response.status.running) {
          this.onRefresh();
        } else if (response.status.running) {
          this.suivi = setTimeout(() => {
            this.load();
          }, SUIVI_MS);
        }
      });
  }
}
