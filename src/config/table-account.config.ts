import { registerAs } from '@nestjs/config';

export function reviewConfiguration(review = 30, advance = 10) {
  if (!Number.isSafeInteger(review) || !Number.isSafeInteger(advance) ||
      review <= 0 || advance <= 0 || advance >= review ||
      review > Math.floor(8640000000000000 / 60000 / 2)) {
    throw new Error('Configuración temporal de cuentas inválida');
  }
  return { reviewMinutes: review, advanceMinutes: advance };
}

export default registerAs('tableAccounts', () => reviewConfiguration(
  Number(process.env.TABLE_ACCOUNT_REVIEW_MINUTES ?? 30),
  Number(process.env.TABLE_ACCOUNT_ALERT_ADVANCE_MINUTES ?? 10),
));
