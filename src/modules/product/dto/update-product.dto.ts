import { IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from 'class-validator';
import { DecimalPrice, IfProvided, Trim } from '../../category/internal/catalog-validation';
import { ProductOptionalFields, imageOptions } from './product-fields.dto';

export class UpdateProductDto extends ProductOptionalFields {
  @IfProvided()
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(150)
  pro_name?: string;

  @IfProvided()
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  pro_short_description?: string;

  @IfProvided()
  @IsString()
  @Matches(/^https?:\/\//i)
  @IsUrl(imageOptions)
  @MaxLength(500)
  pro_image?: string;

  @IfProvided()
  @DecimalPrice()
  pro_price?: string;

  @IfProvided()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  cat_id?: number;
}
