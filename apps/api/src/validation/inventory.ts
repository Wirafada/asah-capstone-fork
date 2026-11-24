import Joi from 'joi';

export const INVENTORY_REASONS = [
  'restock',
  'mortality',
  'correction',
  'sale',
  'void_reversal',
] as const;

export type InventoryReason = (typeof INVENTORY_REASONS)[number];

export type ManualMovementReason = 'restock' | 'mortality' | 'correction';

export type RecordMovementInput =
  | {
      reason: 'restock';
      weightKg: number;
      fishCount: number;
      notes: string;
    }
  | {
      reason: 'mortality';
      weightKg: number;
      fishCount: number;
      notes: string;
    }
  | {
      reason: 'correction';
      deltaWeightKg: number;
      deltaFishCount: number;
      notes: string;
    };

export interface ListMovementsQuery {
  reason?: InventoryReason;
  dateFrom?: string;
  dateTo?: string;
  page: number;
  limit: number;
}

const MAX_WEIGHT_KG = 99999999.99;
const MAX_FISH_COUNT = 2147483647;

const messages = {
  'any.required': '{{#label}} wajib diisi.',
  'any.only': '{{#label}} tidak valid.',
  'string.empty': '{{#label}} wajib diisi.',
  'string.base': '{{#label}} harus berupa teks.',
  'string.max': '{{#label}} maksimal {{#limit}} karakter.',
  'number.base': '{{#label}} harus berupa angka.',
  'number.integer': '{{#label}} harus berupa bilangan bulat.',
  'number.min': '{{#label}} tidak boleh kurang dari {{#limit}}.',
  'number.max': '{{#label}} melebihi batas maksimum.',
  'number.unsafe': '{{#label}} melebihi batas aman.',
  'object.unknown': 'Kolom {{#label}} tidak dikenali.',
  'object.base': 'Data permintaan tidak valid.',
  'correction.emptyDelta':
    'Perubahan berat atau jumlah ikan tidak boleh keduanya 0.',
  'number.precision': '{{#label}} maksimal 2 angka di belakang koma.',
  'date.invalid':
    '{{#label}} harus menggunakan format tanggal YYYY-MM-DD yang valid.',
  'date.range': 'Tanggal mulai tidak boleh melebihi tanggal akhir.',
};

function validateMaxTwoDecimals(
  value: number,
  helpers: Joi.CustomHelpers,
): unknown {
  if (!Number.isFinite(value) || Math.round(value * 100) / 100 !== value) {
    return helpers.error('number.precision');
  }
  return value;
}

const optionalNotesSchema = Joi.string()
  .trim()
  .allow('')
  .max(500)
  .default('')
  .label('Catatan');

const requiredCorrectionNotesSchema = Joi.string()
  .trim()
  .min(1)
  .max(500)
  .required()
  .label('Catatan koreksi');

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
  reason: Joi.string().valid('restock').required().label('Jenis mutasi'),
  weightKg: positiveWeightSchema,
  fishCount: positiveFishSchema,
  notes: optionalNotesSchema,
})
  .required()
  .unknown(false)
  .messages(messages);

const mortalitySchema = Joi.object({
  reason: Joi.string().valid('mortality').required().label('Jenis mutasi'),
  weightKg: positiveWeightSchema,
  fishCount: positiveFishSchema,
  notes: optionalNotesSchema,
})
  .required()
  .unknown(false)
  .messages(messages);

const correctionSchema = Joi.object({
  reason: Joi.string().valid('correction').required().label('Jenis mutasi'),
  deltaWeightKg: Joi.number()
    .min(-MAX_WEIGHT_KG)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Perubahan berat (kg)'),
  deltaFishCount: Joi.number()
    .integer()
    .min(-MAX_FISH_COUNT)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Perubahan jumlah ikan (ekor)'),
  notes: requiredCorrectionNotesSchema,
})
  .required()
  .unknown(false)
  .custom(
    (value: { deltaWeightKg: number; deltaFishCount: number }, helpers) => {
      const roundedWeight = Math.round(value.deltaWeightKg * 100);
      if (roundedWeight === 0 && value.deltaFishCount === 0) {
        return helpers.error('correction.emptyDelta');
      }
      return value;
    },
  )
  .messages(messages);

const fallbackReasonSchema = Joi.object({
  reason: Joi.string()
    .valid('restock', 'mortality', 'correction')
    .required()
    .label('Jenis mutasi'),
})
  .required()
  .unknown(true)
  .messages(messages);

export const recordMovementSchema = Joi.alternatives()
  .conditional('.reason', {
    switch: [
      { is: 'restock', then: restockSchema },
      { is: 'mortality', then: mortalitySchema },
      { is: 'correction', then: correctionSchema },
    ],
    otherwise: fallbackReasonSchema,
  })
  .messages(messages);

function parseCalendarDate(value: string, helpers: Joi.CustomHelpers): unknown {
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

export const listMovementsQuerySchema = Joi.object<ListMovementsQuery>({
  reason: Joi.string()
    .valid(...INVENTORY_REASONS)
    .optional()
    .label('Alasan mutasi'),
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
  page: Joi.number().integer().min(1).max(100000).default(1).label('Halaman'),
  limit: Joi.number().integer().min(1).max(100).default(20).label('Batas data'),
})
  .unknown(false)
  .custom((value: ListMovementsQuery, helpers) => {
    if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) {
      return helpers.error('date.range');
    }
    return value;
  })
  .messages(messages);
