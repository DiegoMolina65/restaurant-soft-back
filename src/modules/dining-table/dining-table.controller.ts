import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { IdParamsDto } from '../../common/http/id-params.dto';
import { DiningTableService } from './dining-table.service';
import { CreateDiningTableDto } from './dto/create-dining-table.dto';
import { UpdateDiningTableDto } from './dto/update-dining-table.dto';
import { ListDiningTablesDto } from './dto/list-dining-tables.dto';
import { BranchIdParamsDto, QrTokenParamsDto } from './dto/table-params.dto';

@Controller()
export class DiningTableController {
  constructor(private readonly tables: DiningTableService) {}

  @Post('branches/:branchId/tables')
  create(@Param() params: BranchIdParamsDto, @Body() dto: CreateDiningTableDto) {
    return this.tables.create(params.branchId, dto);
  }

  @Get('branches/:branchId/tables')
  listForBranch(@Param() params: BranchIdParamsDto, @Query() query: ListDiningTablesDto) {
    return this.tables.listForBranch(params.branchId, query);
  }

  @Get('tables')
  list(@Query() query: ListDiningTablesDto) { return this.tables.list(query); }

  @Get('tables/qr/:token')
  @Header('Cache-Control', 'no-store')
  resolveQr(@Param() params: QrTokenParamsDto) { return this.tables.resolveQr(params.token); }

  @Get('tables/:id')
  findOne(@Param() params: IdParamsDto) { return this.tables.findOne(params.id); }

  @Patch('tables/:id')
  update(@Param() params: IdParamsDto, @Body() dto: UpdateDiningTableDto) {
    return this.tables.update(params.id, dto);
  }

  @Delete('tables/:id')
  @HttpCode(204)
  remove(@Param() params: IdParamsDto) { return this.tables.remove(params.id); }
}
