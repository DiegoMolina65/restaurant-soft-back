import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';
import { DecimalPrice, Trim } from '../../category/internal/catalog-validation';

export class ListProductsDto extends PaginationDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  categoryId?: number;

  @IsOptional()
  @DecimalPrice()
  minPrice?: string;

  @IsOptional()
  @DecimalPrice()
  maxPrice?: string;

  @IsIn(['pro_id', 'pro_name', 'pro_price'])
  sortBy: 'pro_id' | 'pro_name' | 'pro_price' = 'pro_name';
}
