import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';

export class ListBranchesDto extends PaginationDto {
  @IsIn(['bra_id', 'bra_name'])
  sortBy: 'bra_id' | 'bra_name' = 'bra_id';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  restaurantId?: number;
}
