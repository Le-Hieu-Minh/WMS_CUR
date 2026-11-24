import { env } from '@/config/env';

/** Ngày hôm nay (YYYY-MM-DD) theo múi giờ nghiệp vụ, không theo UTC. */
export function todayISO(now = new Date(), timeZone = env.appTimezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
