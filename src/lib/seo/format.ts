const INT = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export const formatInt = (value: number) => INT.format(Math.round(value));

export const formatCtr = (value: number | null | undefined) => {
  if (value == null || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
};

export const formatPosition = (value: number | null | undefined) => {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(1);
};

export const formatShare = (value: number) => `${value.toFixed(1)}%`;
