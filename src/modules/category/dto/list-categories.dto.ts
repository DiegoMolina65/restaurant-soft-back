import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';
import { Trim } from '../internal/catalog-validation';

export class ListCategoriesDto extends PaginationDto {
  @IsOptional()
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  name?: string;

  @IsIn(['cat_display_order', 'cat_id', 'cat_name'])
  sortBy: 'cat_display_order' | 'cat_id' | 'cat_name' = 'cat_display_order';
}
