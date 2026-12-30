import { IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from 'class-validator';
import { DecimalPrice, IfProvided, Trim } from '../../category/internal/catalog-validation';

export const imageOptions = { protocols: ['http', 'https'], require_protocol: true, require_valid_protocol: true, disallow_auth: true, require_tld: false };

export class ProductOptionalFields {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  pro_long_description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  pro_preparation_time?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  pro_servings?: string | null;
}

