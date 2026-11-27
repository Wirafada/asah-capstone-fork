import Joi from 'joi';

export const MAX_WEIGHT_KG = 99999999.99;
export const MAX_FISH_COUNT = 2147483647;
export const MIN_DASHBOARD_DATE = '1970-01-01';
export const MAX_DASHBOARD_SPAN_DAYS = 1827;

const JAKARTA_YMD_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayJakartaYmd(now: Date = new Date()): string {
  return JAKARTA_YMD_FORMATTER.format(now);
}

export const sharedValidationMessages = {
  'any.required': '{{#label}} wajib diisi.',
  'any.only': '{{#label}} tidak valid.',
  'string.empty': '{{#label}} wajib diisi.',
  'string.base': '{{#label}} harus berupa teks.',
  'string.max': '{{#label}} maksimal {{#limit}} karakter.',
  'string.guid': '{{#label}} harus berupa UUID yang valid.',
  'number.base': '{{#label}} harus berupa angka.',
  'number.integer': '{{#label}} harus berupa bilangan bulat.',
  'number.min': '{{#label}} tidak boleh kurang dari {{#limit}}.',
  'number.max': '{{#label}} melebihi batas maksimum.',
  'number.unsafe': '{{#label}} melebihi batas aman.',
  'object.unknown': 'Kolom {{#label}} tidak dikenali.',
  'object.base': 'Data permintaan tidak valid.',
  'number.precision': '{{#label}} maksimal 2 angka di belakang koma.',
  'date.invalid':
    '{{#label}} harus menggunakan format tanggal YYYY-MM-DD yang valid.',
  'date.future': '{{#label}} tidak boleh melebihi hari ini.',
  'date.range': 'Tanggal mulai tidak boleh melebihi tanggal akhir.',
  'date.tooEarly': `{{#label}} tidak boleh sebelum ${MIN_DASHBOARD_DATE}.`,
  'date.maxSpan': `Rentang tanggal dasbor maksimal ${MAX_DASHBOARD_SPAN_DAYS} hari (5 tahun).`,
};

export function validateMaxTwoDecimals(
  value: number,
  helpers: Joi.CustomHelpers,
): unknown {
  if (!Number.isFinite(value) || Math.round(value * 100) / 100 !== value) {
    return helpers.error('number.precision');
  }
  return value;
}

export function parseCalendarDate(
  value: string,
  helpers: Joi.CustomHelpers,
): unknown {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return helpers.error('date.invalid');
  }
  const [yearPart, monthPart, dayPart] = value.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return helpers.error('date.invalid');
  }
  return value;
}

export function validatePastOrTodayJakartaDate(
  value: string,
  helpers: Joi.CustomHelpers,
): unknown {
  const parsed = parseCalendarDate(value, helpers);
  if (parsed !== value) {
    return parsed;
  }
  if (value > getTodayJakartaYmd()) {
    return helpers.error('date.future');
  }
  return value;
}

export function validateDateRange<
  T extends { dateFrom?: string; dateTo?: string },
>(value: T, helpers: Joi.CustomHelpers): T | Joi.ErrorReport {
  if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) {
    return helpers.error('date.range');
  }
  return value;
}

export function diffCalendarDaysInclusive(
  dateFrom: string,
  dateTo: string,
): number {
  const [fy, fm, fd] = dateFrom.split('-').map(Number);
  const [ty, tm, td] = dateTo.split('-').map(Number);
  const fromDt = new Date(0);
  fromDt.setUTCFullYear(fy!, fm! - 1, fd!);
  fromDt.setUTCHours(0, 0, 0, 0);
  const toDt = new Date(0);
  toDt.setUTCFullYear(ty!, tm! - 1, td!);
  toDt.setUTCHours(0, 0, 0, 0);
  return Math.round((toDt.getTime() - fromDt.getTime()) / 86_400_000) + 1;
}
