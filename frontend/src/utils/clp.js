// Los montos individuales de la API son enteros seguros. Los agregados pueden superarlos.
export function compactClp(value) {
  const exact = BigInt(value);
  return exact >= BigInt(Number.MIN_SAFE_INTEGER) && exact <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(exact) : exact;
}

export function sumClp(records, amount) {
  return compactClp(records.reduce((total, record) => total + BigInt(record[amount]), 0n));
}

export function averageClp(total, count) {
  const divisor = BigInt(count);
  return compactClp((BigInt(total) + divisor / 2n) / divisor);
}
