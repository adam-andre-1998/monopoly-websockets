export { default as tileState, colorGroups } from './tileState';
export { default as chestCards } from './chestCards';
export { default as chanceCards } from './chanceCards';
export * from './types';
export * from './events';
export * from './property';
export const mortgageAmount = (price: number): number => Math.floor(price / 2);
export const mortgageFee = (price: number): number => Math.ceil(price / 10);
export const unmortgageAmount = (price: number): number => mortgageAmount(price) + mortgageFee(price);
