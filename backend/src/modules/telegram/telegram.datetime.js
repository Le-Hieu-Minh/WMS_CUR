function getTimeZoneOffsetMs(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtc - date.getTime();
}

export function zonedYmd(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

export function addCalendarDays(ymd, days) {
  const utc = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day + days));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

export function zonedLocalToUtc(year, month, day, hour, minute, second, ms, timeZone) {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  let instant = wallAsUtc - getTimeZoneOffsetMs(new Date(wallAsUtc), timeZone);
  instant = wallAsUtc - getTimeZoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

export function getZonedDayRange(timeZone, dayOffset = 0, now = new Date()) {
  const ymd = addCalendarDays(zonedYmd(now, timeZone), dayOffset);
  const start = zonedLocalToUtc(ymd.year, ymd.month, ymd.day, 0, 0, 0, 0, timeZone);
  const next = addCalendarDays(ymd, 1);
  const nextStart = zonedLocalToUtc(next.year, next.month, next.day, 0, 0, 0, 0, timeZone);
  return {
    start,
    end: new Date(nextStart.getTime() - 1),
    ymd,
  };
}

export function formatDateTime(value, timeZone) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export function formatDate(value, timeZone) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));
}

export function formatNumber(value) {
  return new Intl.NumberFormat('vi-VN').format(Number(value || 0));
}

export function formatMoney(value) {
  return `${formatNumber(Math.round(Number(value || 0)))} đ`;
}
