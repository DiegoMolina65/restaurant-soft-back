import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';

export class ListDiningTablesDto extends PaginationDto {
  @IsIn(['dta_id', 'dta_number', 'dta_capacity', 'dta_status'])
  sortBy: 'dta_id' | 'dta_number' | 'dta_capacity' | 'dta_status' = 'dta_id';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  branchId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsIn([1, 2, 3, 4])
  dta_status?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  name?: string;
}
