import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class CreateBranchDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  bra_name!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(255)
  bra_address!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(30)
  bra_phone!: string;
}
