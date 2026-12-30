import { Transform } from 'class-transformer';
import { IsString, Matches, ValidateIf } from 'class-validator';

// Reject any character after the decimal, including a trailing newline.
export const pricePattern = /^[0-9]{1,8}(?:\.[0-9]{1,2})?$(?![\s\S])/;

export const Trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
export const IfProvided = () => ValidateIf((_obj, value) => value !== undefined);

export function DecimalPrice(): PropertyDecorator {
  return (target, key) => {
    IsString()(target, key);
    Matches(pricePattern, { message: 'El precio debe ser una cadena decimal entre 0.00 y 99999999.99, con hasta dos decimales' })(target, key);
  };
}
