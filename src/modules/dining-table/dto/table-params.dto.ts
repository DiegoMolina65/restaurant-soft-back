import { Type } from 'class-transformer';
import { IsInt, IsString, Max, Min } from 'class-validator';

export class BranchIdParamsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  branchId!: number;
}

export class QrTokenParamsDto {
  @IsString()
  token!: string;
}
