// bourse-custom : filtre « Top 500 mondial »
import { HasPermission } from '@ghostfolio/api/decorators/has-permission.decorator';
import { RequiresScope } from '@ghostfolio/api/decorators/requires-scope.decorator';
import { UpdateScreenerRulesDto } from '@ghostfolio/common/dtos';
import { ScreenerResponse, ScreenerRules } from '@ghostfolio/common/interfaces';
import { permissions } from '@ghostfolio/common/permissions';
import { scopes } from '@ghostfolio/common/scopes';

import { Body, Controller, Get, Post, Put } from '@nestjs/common';

import { ScreenerService } from './screener.service';

@Controller('screener')
export class ScreenerController {
  public constructor(private readonly screenerService: ScreenerService) {}

  @Get()
  @HasPermission(permissions.readWatchlist)
  @RequiresScope(scopes.watchlistRead)
  public async getScreener(): Promise<ScreenerResponse> {
    return this.screenerService.getResponse();
  }

  /** Relance l'analyse (≈ 4 min) ; la page suit l'avancement via GET */
  @HasPermission(permissions.createWatchlistItem)
  @Post('refresh')
  @RequiresScope(scopes.watchlistCreate)
  public async refresh(): Promise<{ started: boolean }> {
    return { started: this.screenerService.refresh() };
  }

  @HasPermission(permissions.createWatchlistItem)
  @Put('rules')
  @RequiresScope(scopes.watchlistCreate)
  public async updateRules(
    @Body() changes: UpdateScreenerRulesDto
  ): Promise<ScreenerRules> {
    return this.screenerService.updateRules(changes);
  }
}
