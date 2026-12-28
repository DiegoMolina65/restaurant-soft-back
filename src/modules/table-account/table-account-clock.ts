import { Injectable } from '@nestjs/common';

@Injectable()
export class TableAccountClock {
  now(): Date { return new Date(); }
}
