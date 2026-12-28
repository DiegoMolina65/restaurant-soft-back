import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export class UpdateBranchDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  bra_name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  bra_address?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(30)
  bra_phone?: string;
}
