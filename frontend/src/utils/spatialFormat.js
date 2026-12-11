const meters = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
const converted = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 6 });

export function surfaceText(value) {
  return `${meters.format(value)} m² · ${converted.format(value / 10000)} ha · ${converted.format(value / 1000000)} km²`;
}

export function perimeterText(value) {
  return `${meters.format(value)} m · ${converted.format(value / 1000)} km`;
}
