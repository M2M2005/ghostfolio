import { UserService } from '@ghostfolio/client/services/user/user.service';
import { DEFAULT_LOCALE } from '@ghostfolio/common/config';
import {
  AssetProfileIdentifier,
  Benchmark,
  User
} from '@ghostfolio/common/interfaces';
import { hasPermission, permissions } from '@ghostfolio/common/permissions';
import { internalRoutes } from '@ghostfolio/common/routes/routes';
import { hasScope, scopes } from '@ghostfolio/common/scopes';
import { GfBenchmarkComponent } from '@ghostfolio/ui/benchmark';
import { GfFabComponent } from '@ghostfolio/ui/fab';
import { GfPremiumIndicatorComponent } from '@ghostfolio/ui/premium-indicator';
import { DataService } from '@ghostfolio/ui/services';

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  inject,
  OnInit
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterModule } from '@angular/router';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';
import { DeviceDetectorService } from 'ngx-device-detector';

import { HomeWatchlistService } from './home-watchlist.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    GfBenchmarkComponent,
    GfFabComponent,
    GfPremiumIndicatorComponent,
    IonIcon,
    MatButtonModule,
    RouterModule
  ],
  providers: [HomeWatchlistService],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  selector: 'gf-home-watchlist',
  styleUrls: ['./home-watchlist.scss'],
  templateUrl: './home-watchlist.html'
})
export class GfHomeWatchlistComponent implements OnInit {
  protected readonly DEFAULT_LOCALE = DEFAULT_LOCALE;
  protected readonly internalRoutes = internalRoutes;

  protected hasPermissionToCreateWatchlistItem: boolean;
  protected hasPermissionToDeleteWatchlistItem: boolean;
  /** bourse-custom : bouton « Actualiser » (admin) */
  protected hasPermissionToRefreshWatchlist = false;
  protected isRefreshing = false;
  protected lastRefresh?: string;
  protected refreshError = false;
  protected user: User;
  protected watchlist: Benchmark[];

  protected readonly deviceType = computed(
    () => this.deviceDetectorService.deviceInfo().deviceType
  );

  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly dataService = inject(DataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly deviceDetectorService = inject(DeviceDetectorService);
  private readonly homeWatchlistService = inject(HomeWatchlistService);
  private readonly userService = inject(UserService);

  public constructor() {
    addIcons({ refreshOutline });

    this.homeWatchlistService.refresh$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadWatchlistData();
      });

    this.userService.stateChanged
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state) => {
        if (state?.user) {
          this.user = state.user;

          this.hasPermissionToCreateWatchlistItem =
            hasPermission(
              this.user.permissions,
              permissions.createWatchlistItem
            ) && hasScope(this.user.scopes, scopes.watchlistCreate);
          this.hasPermissionToDeleteWatchlistItem =
            hasPermission(
              this.user.permissions,
              permissions.deleteWatchlistItem
            ) && hasScope(this.user.scopes, scopes.watchlistDelete);
          this.hasPermissionToRefreshWatchlist = hasPermission(
            this.user.permissions,
            permissions.accessAdminControl
          );

          this.changeDetectorRef.markForCheck();
        }
      });
  }

  /** bourse-custom : cours, analystes et dernières clôtures récupérés à nouveau */
  protected onRefresh() {
    this.isRefreshing = true;
    this.refreshError = false;
    this.changeDetectorRef.markForCheck();

    this.dataService
      .refreshWatchlist()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.isRefreshing = false;
          this.refreshError = true;

          this.changeDetectorRef.markForCheck();
        },
        next: ({ watchlist }) => {
          this.isRefreshing = false;
          this.lastRefresh = new Date().toLocaleTimeString(
            this.user?.settings?.locale ?? DEFAULT_LOCALE,
            { hour: '2-digit', minute: '2-digit' }
          );
          this.watchlist = watchlist ?? [];

          this.changeDetectorRef.markForCheck();
        }
      });
  }

  public ngOnInit() {
    this.loadWatchlistData();
  }

  protected onWatchlistItemDeleted({
    dataSource,
    symbol
  }: AssetProfileIdentifier) {
    this.dataService
      .deleteWatchlistItem({ dataSource, symbol })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          return this.loadWatchlistData();
        }
      });
  }

  private loadWatchlistData() {
    this.dataService
      .fetchWatchlist()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          this.watchlist = [];

          this.changeDetectorRef.markForCheck();
        },
        next: ({ watchlist }) => {
          this.watchlist = watchlist ?? [];

          this.changeDetectorRef.markForCheck();
        }
      });
  }
}
