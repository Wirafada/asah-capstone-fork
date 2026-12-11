import Joi from 'joi';
import {
  MAX_FISH_COUNT,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  SUMBER_DATA_VALUES,
  validateDateRange,
  validateMaxTwoDecimals,
  type SumberData,
} from './common.js';

export const INVENTORY_REASONS = [
  'masuk',
  'kematian',
  'koreksi',
  'terjual',
  'batal_transaksi',
] as const;

export type InventoryReason = (typeof INVENTORY_REASONS)[number];

export type ManualMovementReason = 'masuk' | 'kematian' | 'koreksi';

export type RecordMovementInput =
  | {
      jenis: 'masuk';
      berat_kg: number;
      jumlah_ekor: number;
      id_referensi?: string | null;
      keterangan: string;
    }
  | {
      jenis: 'kematian';
      berat_kg: number;
      jumlah_ekor: number;
      keterangan: string;
    }
  | {
      jenis: 'koreksi';
      perubahan_kg: number;
      perubahan_ekor: number;
      keterangan: string;
    };

export interface ListMovementsQuery {
  jenis?: InventoryReason;
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  sumber_data?: SumberData;
  halaman: number;
  batas: number;
  semua: boolean;
}

const messages = {
  ...sharedValidationMessages,
  'correction.emptyDelta':
    'Perubahan berat atau jumlah ikan tidak boleh keduanya 0.',
};

const optionalNotesSchema = Joi.string()
  .trim()
  .allow('')
  .max(500)
  .default('')
  .label('Keterangan');

const requiredCorrectionNotesSchema = Joi.string()
  .trim()
  .min(1)
  .max(500)
  .required()
  .label('Keterangan koreksi');

const optionalReferenceIdSchema = Joi.custom((value: unknown, helpers) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return helpers.error('string.base');
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (trimmed.length > 64) {
    return helpers.error('string.max', { limit: 64 });
  }
  return trimmed;
})
  .allow(null)
  .default(null)
  .label('ID referensi');

const positiveWeightSchema = Joi.number()
  .min(0.01)
  .max(MAX_WEIGHT_KG)
  .custom(validateMaxTwoDecimals)
  .required()
  .label('Berat (kg)');

const positiveFishSchema = Joi.number()
  .integer()
  .min(1)
  .max(MAX_FISH_COUNT)
  .required()
  .label('Jumlah ikan (ekor)');

const restockSchema = Joi.object({
  jenis: Joi.string().valid('masuk').required().label('Jenis mutasi'),
  berat_kg: positiveWeightSchema,
  jumlah_ekor: positiveFishSchema,
  id_referensi: optionalReferenceIdSchema,
  keterangan: optionalNotesSchema,
})
  .required()
  .unknown(false)
  .messages(messages);

const mortalitySchema = Joi.object({
  jenis: Joi.string().valid('kematian').required().label('Jenis mutasi'),
  berat_kg: positiveWeightSchema,
  jumlah_ekor: positiveFishSchema,
  keterangan: optionalNotesSchema,
})
  .required()
  .unknown(false)
  .messages(messages);

const correctionSchema = Joi.object({
  jenis: Joi.string().valid('koreksi').required().label('Jenis mutasi'),
  perubahan_kg: Joi.number()
    .min(-MAX_WEIGHT_KG)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Perubahan berat (kg)'),
  perubahan_ekor: Joi.number()
    .integer()
    .min(-MAX_FISH_COUNT)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Perubahan jumlah ikan (ekor)'),
  keterangan: requiredCorrectionNotesSchema,
})
  .required()
  .unknown(false)
  .custom(
    (value: { perubahan_kg: number; perubahan_ekor: number }, helpers) => {
      const roundedWeight = Math.round(value.perubahan_kg * 100);
      if (roundedWeight === 0 && value.perubahan_ekor === 0) {
        return helpers.error('correction.emptyDelta');
      }
      return value;
    },
  )
  .messages(messages);

const fallbackReasonSchema = Joi.object({
  jenis: Joi.string()
    .valid('masuk', 'kematian', 'koreksi')
    .required()
    .label('Jenis mutasi'),
})
  .required()
  .unknown(true)
  .messages(messages);

export const recordMovementSchema = Joi.alternatives()
  .conditional('.jenis', {
    switch: [
      { is: 'masuk', then: restockSchema },
      { is: 'kematian', then: mortalitySchema },
      { is: 'koreksi', then: correctionSchema },
    ],
    otherwise: fallbackReasonSchema,
  })
  .messages(messages);

export const listMovementsQuerySchema = Joi.object<ListMovementsQuery>({
  jenis: Joi.string()
    .valid(...INVENTORY_REASONS)
    .optional()
    .label('Jenis mutasi'),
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
  .messages(messages);
