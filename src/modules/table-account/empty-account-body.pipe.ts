import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

@Injectable()
export class EmptyAccountBodyPipe implements PipeTransform {
  transform(value: unknown): void {
    if (value === undefined || (value !== null && typeof value === 'object' &&
        !Array.isArray(value) && Object.keys(value).length === 0)) return;
    throw new BadRequestException('Esta operación no acepta campos en el cuerpo');
  }
}
