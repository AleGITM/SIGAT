const colors = ["#176b69", "#965d22", "#315b91", "#93466c", "#536b28", "#6b4a9c", "#8a4840", "#32677a"];

export function spatialColor(id) {
  const serial = Number(id.slice(5));
  return colors[(serial - 1) % colors.length] ?? colors[0];
}
