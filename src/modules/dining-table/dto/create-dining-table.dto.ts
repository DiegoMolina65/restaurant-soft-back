import { IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class CreateDiningTableDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(20)
  dta_number!: string;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  dta_capacity?: number | null;
}
