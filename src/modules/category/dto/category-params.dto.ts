import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { RestaurantIdParamsDto } from '../../../common/http/id-params.dto';

export class RestaurantCategoryParamsDto extends RestaurantIdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  categoryId!: number;
}
