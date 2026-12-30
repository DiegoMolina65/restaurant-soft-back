import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { RestaurantIdParamsDto } from '../../../common/http/id-params.dto';

export class RestaurantProductParamsDto extends RestaurantIdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  productId!: number;
}
