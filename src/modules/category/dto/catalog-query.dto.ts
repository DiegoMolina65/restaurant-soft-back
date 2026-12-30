import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../internal/catalog-validation';

// Public endpoints expose only the fixed menu ordering, not admin sorting.
export class CatalogListQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(150)
  name?: string;
}

// The global whitelist rejects query fields for routes without filters.
export class NoCatalogQueryDto {}
