export const firstInvestmentYear = 2027;
export const lastInvestmentYear = 2100;
export const investmentYears = Array.from(
  { length: lastInvestmentYear - firstInvestmentYear + 1 }, (_, index) => firstInvestmentYear + index,
);
