import { IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class UpdateRestaurantDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  res_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  res_image?: string | null;
}
