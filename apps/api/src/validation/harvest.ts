import Joi from 'joi';
import {
  getTodayJakartaYmd,
  MAX_FISH_COUNT,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  SUMBER_DATA_VALUES,
  validateDateRange,
  validateMaxTwoDecimals,
  validatePastOrTodayJakartaDate,
  type SumberData,
} from './common.js';
import { MAX_POND_LOCATION_LENGTH } from './harvest.constants.js';

export { getTodayJakartaYmd };

export interface SaveHarvestInput {
  tanggal_panen: string;
  jumlah_ekor: number;
  berat_kg: number;
  kolam: string;
  catatan: string;
}

export interface HarvestIdParams {
  id: string;
}

export interface ListHarvestsQuery {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  kolam?: string;
  sumber_data?: SumberData;
  halaman: number;
  batas: number;
  semua: boolean;
}

export const harvestPayloadSchema = Joi.object<SaveHarvestInput>({
  tanggal_panen: Joi.string()
    .trim()
    .custom(validatePastOrTodayJakartaDate)
    .required()
    .label('Tanggal panen'),
  jumlah_ekor: Joi.number()
    .integer()
    .min(1)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Jumlah ikan (ekor)'),
  berat_kg: Joi.number()
    .min(0.01)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Total berat (kg)'),
  kolam: Joi.string()
    .trim()
    .allow('')
    .max(MAX_POND_LOCATION_LENGTH)
    .default('')
    .label('Kolam'),
  catatan: Joi.string()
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
  tanggal_mulai: Joi.string()
    .trim()
    .custom(parseCalendarDate)
    .optional()
    .label('Tanggal mulai'),
  tanggal_akhir: Joi.string()
    .trim()
    .custom(parseCalendarDate)
    .optional()
    .label('Tanggal akhir'),
  kolam: Joi.string()
    .trim()
    .allow('')
    .max(MAX_POND_LOCATION_LENGTH)
    .optional()
    .label('Kolam'),
  sumber_data: Joi.string()
    .valid(...SUMBER_DATA_VALUES)
    .optional()
    .label('Sumber data'),
  halaman: Joi.number()
    .integer()
    .min(1)
    .max(100000)
    .default(1)
    .label('Halaman'),
  batas: Joi.number()
    .integer()
    .min(1)
    .max(1000)
    .default(20)
    .label('Batas data'),
  semua: Joi.boolean().default(false).label('Semua data'),
})
  .unknown(false)
  .custom(validateDateRange)
  .messages(sharedValidationMessages);
