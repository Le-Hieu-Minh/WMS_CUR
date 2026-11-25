const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

export function formatReportCell(value) {
  const text = String(value ?? '');
  return ISO_DATE_TIME.test(text) ? text.slice(0, 10) : text;
}
