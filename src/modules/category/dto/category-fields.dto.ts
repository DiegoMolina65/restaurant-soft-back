import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { IfProvided, Trim } from '../internal/catalog-validation';

export class CategoryOptionalFields {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  cat_description?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  cat_display_order?: number | null;
}

