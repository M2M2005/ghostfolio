// bourse-custom : filtre « Top 500 mondial »
import { DataProviderModule } from '@ghostfolio/api/services/data-provider/data-provider.module';
import { ImpersonationModule } from '@ghostfolio/api/services/impersonation/impersonation.module';
import { PropertyModule } from '@ghostfolio/api/services/property/property.module';

import { Module } from '@nestjs/common';

import { ScreenerController } from './screener.controller';
import { ScreenerService } from './screener.service';

@Module({
  controllers: [ScreenerController],
  imports: [DataProviderModule, ImpersonationModule, PropertyModule],
  providers: [ScreenerService]
})
export class ScreenerModule {}
