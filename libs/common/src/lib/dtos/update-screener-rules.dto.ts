// bourse-custom : règles du filtre « Top 500 mondial »
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class UpdateScreenerRulesDto {
  @IsNumber()
  @IsOptional()
  @Max(200)
  @Min(-100)
  lowPotentialMinPct?: number;

  @IsInt()
  @IsOptional()
  @Max(100)
  @Min(0)
  minAnalysts?: number;

  @IsNumber()
  @IsOptional()
  @Max(5)
  @Min(1)
  recommendationMax?: number;

  @IsInt()
  @IsOptional()
  @Max(1000)
  @Min(10)
  size?: number;
}
