import { money, number } from "../../utils/format.js";

const definitions = {
  barras: ["Barras", "bar"],
  horizontal: ["Barras horizontales", "bar"],
  apiladas: ["Barras apiladas", "bar"],
  linea: ["Línea temporal", "line"],
  area: ["Área", "line"],
  distribucion: ["Dona (distribución)", "doughnut"],
  dispersion: ["Dispersión", "scatter"],
  burbujas: ["Burbujas", "bubble"],
  radar: ["Radar", "radar"],
  combinado: ["Combinado (barras y línea)", "bar"],
};
const colors = ["#167d8d", "#8b6435", "#776397", "#38825b", "#df9d49"];
const grid = "#edf1f4";
const compactNumber = new Intl.NumberFormat("es-CL", { notation: "compact", maximumFractionDigits: 1 });
const compactMoney = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", notation: "compact", maximumFractionDigits: 1 });
const year = new Intl.NumberFormat("es-CL", { useGrouping: false });
const exact = (unit, value) => unit === "clp" ? money.format(BigInt(value)) : (unit === "year" ? year : number).format(value);
const numeric = (value) => value != null && Number.isFinite(Number(value));
const hasValue = (rows, series) => rows.some((row) => numeric(row[series.key]) && Number(row[series.key]) > 0);

export function availableCharts({ rows, series, breakdown = [], temporal = false, x }) {
  const active = series.filter((item) => hasValue(rows, item));
  const stack = breakdown.filter((item) => hasValue(rows, item));
  const points = x && rows.filter((row) => numeric(row[x.key]) && active.some((item) => numeric(row[item.key])));
  const compatible = {
    barras: active.length > 0,
    horizontal: active.length > 0,
    apiladas: stack.length > 1,
    linea: temporal && active.length > 0,
    area: temporal && rows.length > 1 && active.length > 0,
    distribucion: series.length === 1 && active.length === 1 && rows.every((row) => Number(row[series[0].key]) >= 0),
    dispersion: points?.length >= 2,
    burbujas: points?.length >= 2 && active.some((item) => item.sizeKey && points.filter((row) => Number(row[item.sizeKey]) > 0).length >= 2),
    radar: !temporal && rows.length >= 3 && rows.length <= 12 && active.length > 0,
    combinado: temporal && rows.length > 1 && (active.length === 2 || stack.length === 2),
  };
  return Object.entries(definitions).filter(([id]) => compatible[id]).map(([id, [label]]) => ({ id, label }));
}

export function effectiveChart(model, selected) {
  const choices = availableCharts(model);
  return { choices, mode: choices.some(({ id }) => id === selected) ? selected : choices[0]?.id };
}

const millions = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, useGrouping: "always" });
const clpTick = (value) => Math.abs(value) >= 1e6 ? `$${millions.format(value / 1e6)} M` : compactMoney.format(value);
const wrapLabel = (text, width = 16) => String(text).split(" ").reduce((lines, word) => {
  const last = lines.at(-1);
  if (last && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
  else lines.push(word);
  return lines;
}, []);
const tick = (unit) => (value) => unit === "clp" ? clpTick(value) : (unit === "year" ? year : compactNumber).format(value);

export function buildInvestmentChart(model, mode, reduced = false) {
  const { rows, series, breakdown = [], unit, x } = model;
  const points = mode === "dispersion" || mode === "burbujas";
  const bubbles = mode === "burbujas";
  const doughnut = mode === "distribucion";
  const horizontal = mode === "horizontal";
  const stacked = mode === "apiladas";
  const radar = mode === "radar";
  const combined = mode === "combinado";
  const line = mode === "linea" || mode === "area";
  const displayed = (stacked || (combined && series.filter((item) => hasValue(rows, item)).length < 2) ? breakdown : series)
    .filter((item) => !bubbles || (item.sizeKey && hasValue(rows, { key: item.sizeKey })));
  const maxSize = bubbles ? Math.max(1, ...displayed.flatMap(({ sizeKey }) => rows.map((row) => Number(row[sizeKey]) || 0))) : 1;
  const labels = rows.map(({ label }) => label);
  const datasets = displayed.map(({ label, key, color, sizeKey }, index) => {
    const tone = color ?? colors[index % colors.length];
    const rowColors = rows.map((row, position) => row.color ?? (doughnut ? colors[position % colors.length] : tone));
    const plotted = points ? rows.filter((row) => numeric(row[x.key]) && numeric(row[key]) && (!bubbles || Number(row[sizeKey]) > 0)) : rows;
    const dataset = {
      label, exactValues: plotted.map((row) => row[key]),
      data: plotted.map((row) => points ? {
        x: Number(row[x.key]), y: Number(row[key]),
        ...(bubbles && { r: 4 + 14 * Math.sqrt(Number(row[sizeKey]) / maxSize) }),
      } : (numeric(row[key]) ? Number(row[key]) : null)),
      backgroundColor: line || radar ? tone + "35" : (index > 0 && rows.some((row) => row.color)
        ? rowColors.map((color) => color + "85") : rowColors),
      borderColor: doughnut ? "#fff" : tone,
      borderWidth: doughnut ? 2 : (line || radar || combined ? 2 : 1),
      borderRadius: stacked || points ? 0 : 4,
      pointBackgroundColor: line || radar || combined ? rowColors : undefined,
      pointRadius: line || radar ? 3 : undefined,
      tension: mode === "linea" ? 0.15 : 0,
      ...(mode === "area" && { fill: "origin" }),
      ...(combined && { type: index === 0 ? "bar" : "line", order: index === 0 ? 2 : 1 }),
      ...(points && { pointRows: plotted, sizeKey, backgroundColor: plotted.map((row) => row.color ?? tone) }),
    };
    return dataset;
  });
  const valueScale = { beginAtZero: true, ticks: { precision: unit === "count" ? 0 : undefined, callback: tick(unit) }, grid: { color: grid } };
  const categoryScale = { grid: { display: false }, stacked };
  const wrappedCategories = labels.length <= 10 ? { ...categoryScale, ticks: { maxRotation: 0, autoSkip: false,
    callback(value) { return wrapLabel(this.getLabelForValue(value)); } } } : categoryScale;
  const scales = doughnut ? undefined : radar ? { r: valueScale } : points ? {
    x: { type: "linear", ticks: { callback: tick(x.unit), precision: x.unit === "clp" ? undefined : 0 }, title: { display: true, text: x.label } },
    y: { ...valueScale, title: { display: true, text: displayed.length === 1 ? displayed[0].label : unit === "clp" ? "Monto (CLP)" : "Cantidad de registros" } },
  } : horizontal ? { x: valueScale, y: categoryScale } : { x: wrappedCategories, y: { ...valueScale, stacked } };
  return {
    type: definitions[mode][1],
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: reduced ? false : { duration: 140 },
      ...(horizontal && { indexAxis: "y" }), ...(doughnut && { cutout: "65%" }), scales,
      plugins: {
        legend: { display: doughnut || displayed.length > 1, position: "bottom", labels: { boxWidth: 12 } },
        tooltip: { callbacks: {
          ...(points && { title: ([{ dataset, dataIndex }]) => dataset.pointRows[dataIndex].label }),
          label: ({ dataset, dataIndex }) => {
            const value = `${dataset.label}: ${exact(unit, dataset.exactValues[dataIndex])}`;
            if (!points) return displayed.length === 1 ? exact(unit, dataset.exactValues[dataIndex]) : value;
            const row = dataset.pointRows[dataIndex];
            return [`${x.label}: ${exact(x.unit, row[x.key])}`, value,
              ...(bubbles ? [`Tamaño · ${number.format(row[dataset.sizeKey])} registros`] : [])];
          },
        } },
      },
    },
  };
}
