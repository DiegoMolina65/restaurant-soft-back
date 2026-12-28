import { Body, Controller, Get, Header, Param, Patch, Post, Query } from '@nestjs/common';
import { IdParamsDto } from '../../common/http/id-params.dto';
import { PaginationDto } from '../../common/http/pagination.dto';
import { BranchIdParamsDto, QrTokenParamsDto } from '../dining-table/dto/table-params.dto';
import { TableAccountService } from './table-account.service';
import { TableIdParamsDto } from './dto/table-account-params.dto';
import { ListTableAccountsDto } from './dto/list-table-accounts.dto';
import { EmptyAccountBodyPipe } from './empty-account-body.pipe';

@Controller()
export class TableAccountController {
  constructor(private readonly accounts: TableAccountService) {}

  @Post('tables/qr/:token/accounts')
  @Header('Cache-Control', 'no-store')
  open(@Param() params: QrTokenParamsDto, @Body(new EmptyAccountBodyPipe()) _body: unknown) {
    return this.accounts.open(params.token);
  }

  @Get('tables/qr/:token/accounts/current')
  @Header('Cache-Control', 'no-store')
  current(@Param() params: QrTokenParamsDto) { return this.accounts.current(params.token); }

  @Get('tables/:tableId/accounts')
  history(@Param() params: TableIdParamsDto, @Query() query: ListTableAccountsDto) {
    return this.accounts.history(params.tableId, query);
  }

  @Get('table-accounts/:id')
  findOne(@Param() params: IdParamsDto) { return this.accounts.findOne(params.id); }

  @Patch('table-accounts/:id/receivable')
  receivable(@Param() params: IdParamsDto, @Body(new EmptyAccountBodyPipe()) _body: unknown) {
    return this.accounts.receivable(params.id);
  }

  @Patch('table-accounts/:id/close')
  close(@Param() params: IdParamsDto, @Body(new EmptyAccountBodyPipe()) _body: unknown) {
    return this.accounts.close(params.id);
  }

  @Patch('table-accounts/:id/cancel')
  cancel(@Param() params: IdParamsDto, @Body(new EmptyAccountBodyPipe()) _body: unknown) {
    return this.accounts.cancel(params.id);
  }

  @Get('branches/:branchId/table-account-alerts')
  @Header('Cache-Control', 'no-store')
  alerts(@Param() params: BranchIdParamsDto, @Query() query: PaginationDto) {
    return this.accounts.alerts(params.branchId, query);
  }
}
