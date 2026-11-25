import Joi from 'joi';
import {
  MAX_FISH_COUNT,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  validateMaxTwoDecimals,
} from './common.js';

export interface SaveHarvestInput {
  harvestDate: string;
  fishCount: number;
  weightKg: number;
  pondLocation: string;
  notes: string;
}

export interface HarvestIdParams {
  id: string;
}

export interface ListHarvestsQuery {
  dateFrom?: string;
  dateTo?: string;
  pondLocation?: string;
  page: number;
  limit: number;
}

const JAKARTA_YMD_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayJakartaYmd(now: Date = new Date()): string {
  return JAKARTA_YMD_FORMATTER.format(now);
}

const messages = {
  ...sharedValidationMessages,
  'date.future': '{{#label}} tidak boleh melebihi hari ini.',
};

function validateHarvestDate(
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

export const harvestPayloadSchema = Joi.object<SaveHarvestInput>({
  harvestDate: Joi.string()
    .trim()
    .custom(validateHarvestDate)
    .required()
    .label('Tanggal panen'),
  fishCount: Joi.number()
    .integer()
    .min(1)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Jumlah ikan (ekor)'),
  weightKg: Joi.number()
    .min(0.01)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Total berat (kg)'),
  pondLocation: Joi.string()
    .trim()
    .allow('')
    .max(120)
    .default('')
    .label('Lokasi kolam'),
  notes: Joi.string()
    .trim()
    .allow('')
    .max(1000)
    .default('')
    .label('Catatan panen'),
})
  .required()
  .unknown(false)
  .messages(messages);

export const harvestIdParamsSchema = Joi.object<HarvestIdParams>({
  id: Joi.string().uuid().required().label('ID catatan panen'),
})
  .required()
  .unknown(false)
  .messages(messages);

export const listHarvestsQuerySchema = Joi.object<ListHarvestsQuery>({
  dateFrom: Joi.string()
    .trim()
    .custom(parseCalendarDate)
    .optional()
    .label('Tanggal mulai'),
  dateTo: Joi.string()
    .trim()
    .custom(parseCalendarDate)
    .optional()
    .label('Tanggal akhir'),
  pondLocation: Joi.string()
    .trim()
    .allow('')
    .max(120)
    .optional()
    .label('Lokasi kolam'),
  page: Joi.number().integer().min(1).max(100000).default(1).label('Halaman'),
  limit: Joi.number().integer().min(1).max(100).default(20).label('Batas data'),
})
  .unknown(false)
  .custom((value: ListHarvestsQuery, helpers) => {
    if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) {
      return helpers.error('date.range');
    }
    return value;
  })
  .messages(messages);
