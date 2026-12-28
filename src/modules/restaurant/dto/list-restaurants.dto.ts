import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';

export class ListRestaurantsDto extends PaginationDto {
  @IsIn(['res_id', 'res_name'])
  sortBy: 'res_id' | 'res_name' = 'res_id';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
