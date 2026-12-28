import { IsIn, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class UpdateDiningTableDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(20)
  dta_number?: string;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  dta_capacity?: number | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn([1, 3, 4])
  dta_status?: number;
}
