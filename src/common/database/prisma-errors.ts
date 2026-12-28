import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

export async function withPrismaErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      switch (error.code) {
        case 'P2002':
        case 'P2003':
          throw new ConflictException('La operación entra en conflicto con los datos existentes');
        case 'P2025':
          throw new NotFoundException('Recurso no disponible');
        case 'P2000':
        case 'P2011':
          throw new BadRequestException('Los datos proporcionados no son válidos');
      }
    }
    throw error;
  }
}
