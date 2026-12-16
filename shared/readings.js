export const slots = ['Morning (fasting)', 'After breakfast', 'After lunch', 'After dinner'];

export function today(timeZone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type) => parts.find((item) => item.type === type).value;
  return [part('year'), part('month'), part('day')].join('-');
}

export function dateError(date, currentDate) {
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return 'Please enter a valid date.';
  const parsed = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) return 'Please enter a valid date.';
  if (date > currentDate) return 'Date cannot be in the future.';
}

export function readingError({ date, slot, value }, currentDate) {
  if (value == null || (typeof value === 'string' && !value.trim())) return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600) return 'Value must be between 40 and 600 mg/dl.';
  if (!Number.isInteger(slot) || !slots[slot]) return 'Please select a time slot.';
  return dateError(date, currentDate);
}

export function reportRanges(date) {
  const previousEnd = new Date(date.slice(0, 7) + '-01T00:00:00Z');
  previousEnd.setUTCDate(0);
  const end = previousEnd.toISOString().slice(0, 10);
  return {
    daily: [date, date],
    monthToDate: [date.slice(0, 7) + '-01', date],
    monthly: [end.slice(0, 7) + '-01', end],
  };
}
