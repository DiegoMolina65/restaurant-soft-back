import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { RestaurantProductParamsDto } from '../../product/dto/product-params.dto';
import { CatalogListQueryDto } from '../../category/dto/catalog-query.dto';
import { DecimalPrice, IfProvided, Trim } from '../../category/internal/catalog-validation';

export class AdditionParamsDto extends RestaurantProductParamsDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  additionId!: number;
}

export class CreateAdditionDto {
  @Trim() @IsString() @Matches(/\S/) @MaxLength(120)
  add_name!: string;

  @DecimalPrice() @Matches(/[1-9]/, { message: 'El precio debe ser superior a cero' })
  add_price!: string;
}

export class UpdateAdditionDto {
  @IfProvided() @Trim() @IsString() @Matches(/\S/) @MaxLength(120)
  add_name?: string;

  @IfProvided() @DecimalPrice() @Matches(/[1-9]/, { message: 'El precio debe ser superior a cero' })
  add_price?: string;
}

export class AdditionQueryDto extends CatalogListQueryDto {
  @MaxLength(120)
  declare name?: string;
}

export class ListAdditionsDto extends AdditionQueryDto {
  @IsOptional() @DecimalPrice()
  minPrice?: string;

  @IsOptional() @DecimalPrice()
  maxPrice?: string;

  @IsIn(['add_id', 'add_name', 'add_price'])
  sortBy: 'add_id' | 'add_name' | 'add_price' = 'add_name';

  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'asc';
}
