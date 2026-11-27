import Joi from 'joi';
import {
  getTodayJakartaYmd,
  MAX_FISH_COUNT,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  validateMaxTwoDecimals,
  validatePastOrTodayJakartaDate,
} from './common.js';

export { getTodayJakartaYmd };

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

export const harvestPayloadSchema = Joi.object<SaveHarvestInput>({
  harvestDate: Joi.string()
    .trim()
    .custom(validatePastOrTodayJakartaDate)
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
  .messages(sharedValidationMessages);

export const harvestIdParamsSchema = Joi.object<HarvestIdParams>({
  id: Joi.string().uuid().required().label('ID catatan panen'),
})
  .required()
  .unknown(false)
  .messages(sharedValidationMessages);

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
  .messages(sharedValidationMessages);
