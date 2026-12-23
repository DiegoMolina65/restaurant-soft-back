import { Module } from '@nestjs/common';
import { TableAccountController } from './table-account.controller';
import { TableAccountService } from './table-account.service';

@Module({
  controllers: [TableAccountController],
  providers: [TableAccountService],
  exports: [TableAccountService],
})
export class TableAccountModule {}
