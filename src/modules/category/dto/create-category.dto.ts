import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { IfProvided, Trim } from '../internal/catalog-validation';
import { CategoryOptionalFields } from './category-fields.dto';

export class CreateCategoryDto extends CategoryOptionalFields {
  @Trim()
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  cat_name!: string;
}

