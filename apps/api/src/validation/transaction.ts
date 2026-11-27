import Joi from 'joi';
import {
  MAX_FISH_COUNT,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  validateMaxTwoDecimals,
  validatePastOrTodayJakartaDate,
} from './common.js';

export const PICKUP_METHODS = ['pickup_at_store', 'cod', 'deliver'] as const;
export type PickupMethod = (typeof PICKUP_METHODS)[number];

export const TRANSACTION_STATUSES = ['completed', 'voided'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const MAX_PRICE_PER_KG_IDR = 1_000_000_000;

export interface CreateTransactionInput {
  transactionDate: string;
  fishCount: number;
  weightKg: number;
  pricePerKgIdr: number;
  pickupMethod: PickupMethod;
  buyerName: string;
  notes: string;
}

export interface TransactionIdParams {
  id: string;
}

export interface VoidTransactionInput {
  voidReason: string;
}

export interface ListTransactionsQuery {
  dateFrom?: string;
  dateTo?: string;
  pickupMethod?: PickupMethod;
  status?: TransactionStatus;
  page: number;
  limit: number;
}

export const createTransactionSchema = Joi.object<CreateTransactionInput>({
  transactionDate: Joi.string()
    .trim()
    .custom(validatePastOrTodayJakartaDate)
    .required()
    .label('Tanggal transaksi'),
  fishCount: Joi.number()
    .integer()
    .min(1)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Jumlah ikan terjual (ekor)'),
  weightKg: Joi.number()
    .min(0.01)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Berat terjual (kg)'),
  pricePerKgIdr: Joi.number()
    .integer()
    .min(1)
    .max(MAX_PRICE_PER_KG_IDR)
    .required()
    .label('Harga per kg (Rp)'),
  pickupMethod: Joi.string()
    .valid(...PICKUP_METHODS)
    .required()
    .label('Metode pengambilan'),
  buyerName: Joi.string()
    .trim()
    .allow('')
    .max(120)
    .default('')
    .label('Nama pembeli'),
  notes: Joi.string()
    .trim()
    .allow('')
    .max(1000)
    .default('')
    .label('Catatan transaksi'),
})
  .required()
  .unknown(false)
  .messages(sharedValidationMessages);

export const transactionIdParamsSchema = Joi.object<TransactionIdParams>({
  id: Joi.string().uuid().required().label('ID transaksi'),
})
  .required()
  .unknown(false)
  .messages(sharedValidationMessages);

export const voidTransactionSchema = Joi.object<VoidTransactionInput>({
  voidReason: Joi.string()
    .trim()
    .min(1)
    .max(500)
    .required()
    .label('Alasan pembatalan'),
})
  .required()
  .unknown(false)
  .messages(sharedValidationMessages);

export const listTransactionsQuerySchema = Joi.object<ListTransactionsQuery>({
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
  pickupMethod: Joi.string()
    .valid(...PICKUP_METHODS)
    .optional()
    .label('Metode pengambilan'),
  status: Joi.string()
    .valid(...TRANSACTION_STATUSES)
    .optional()
    .label('Status transaksi'),
  page: Joi.number().integer().min(1).max(100000).default(1).label('Halaman'),
  limit: Joi.number().integer().min(1).max(100).default(20).label('Batas data'),
})
  .unknown(false)
  .custom((value: ListTransactionsQuery, helpers) => {
    if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo) {
      return helpers.error('date.range');
    }
    return value;
  })
  .messages(sharedValidationMessages);
