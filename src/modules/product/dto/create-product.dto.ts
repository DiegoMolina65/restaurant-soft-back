import { IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from 'class-validator';
import { DecimalPrice, IfProvided, Trim } from '../../category/internal/catalog-validation';
import { ProductOptionalFields, imageOptions } from './product-fields.dto';

export class CreateProductDto extends ProductOptionalFields {
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(150)
  pro_name!: string;

  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  pro_short_description!: string;

  @IsString()
  @Matches(/^https?:\/\//i)
  @IsUrl(imageOptions)
  @MaxLength(500)
  pro_image!: string;

  @DecimalPrice()
  pro_price!: string;
}

