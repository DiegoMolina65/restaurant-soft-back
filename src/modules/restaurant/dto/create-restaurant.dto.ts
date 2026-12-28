import { IsNotEmpty, IsOptional, IsString, MaxLength, Matches } from 'class-validator';

export class CreateRestaurantDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  res_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  res_image?: string | null;
}
