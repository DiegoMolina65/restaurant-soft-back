import { Module } from '@nestjs/common';
import { AdditionController } from './addition.controller';
import { AdditionService } from './addition.service';
import { AdditionMenuController } from './addition-menu.controller';
import { AdditionMenuService } from './addition-menu.service';

@Module({
  controllers: [AdditionController, AdditionMenuController],
  providers: [AdditionService, AdditionMenuService],
  exports: [AdditionService],
})
export class AdditionModule {}
