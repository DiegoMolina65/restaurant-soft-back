import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/http/pagination.dto';

export class ListTableAccountsDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([1, 2, 3, 4])
  tac_status?: number;

  @IsIn(['tac_id', 'tac_opened_at', 'tac_closed_at', 'tac_status'])
  sortBy: 'tac_id' | 'tac_opened_at' | 'tac_closed_at' | 'tac_status' = 'tac_id';
}
