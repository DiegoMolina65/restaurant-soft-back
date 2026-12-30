import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { QrTokenParamsDto } from '../../dining-table/dto/table-params.dto';

export class MenuCategoryParamsDto extends QrTokenParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  categoryId!: number;
}

export class MenuProductParamsDto extends QrTokenParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  productId!: number;
}
