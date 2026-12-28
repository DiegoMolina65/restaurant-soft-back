import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class IdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  id!: number;
}

export class RestaurantIdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  restaurantId!: number;
}
