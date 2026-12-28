import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import tableAccountConfig from '../../config/table-account.config';
import { TableAccountController } from './table-account.controller';
import { TableAccountService } from './table-account.service';
import { TableAccountClock } from './table-account-clock';

@Module({
  imports: [ConfigModule.forFeature(tableAccountConfig)],
  controllers: [TableAccountController],
  providers: [TableAccountService, TableAccountClock],
  exports: [TableAccountService],
})
export class TableAccountModule {}
