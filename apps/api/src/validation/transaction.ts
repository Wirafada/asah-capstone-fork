import Joi from 'joi';
import {
  MAX_FISH_COUNT,
  MAX_PRICE_PER_KG_IDR,
  MAX_WEIGHT_KG,
  parseCalendarDate,
  sharedValidationMessages,
  SUMBER_DATA_VALUES,
  validateDateRange,
  validateMaxTwoDecimals,
  validatePastOrTodayJakartaDate,
  type SumberData,
} from './common.js';

export { MAX_PRICE_PER_KG_IDR };

export const PICKUP_METHODS = ['lokasi', 'cod', 'antar'] as const;
export type PickupMethod = (typeof PICKUP_METHODS)[number];

export const TRANSACTION_STATUSES = ['selesai', 'dibatalkan'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export interface CreateTransactionInput {
  tanggal_transaksi: string;
  jumlah_ekor: number;
  berat_kg: number;
  harga_per_kg_rp: number;
  metode_pengambilan: PickupMethod;
  nama_pembeli: string;
  catatan: string;
}

export interface TransactionIdParams {
  id: string;
}

export interface VoidTransactionInput {
  alasan_pembatalan: string;
}

export interface ListTransactionsQuery {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  metode_pengambilan?: PickupMethod;
  status?: TransactionStatus;
  sumber_data?: SumberData;
  halaman: number;
  batas: number;
  semua: boolean;
}

export const createTransactionSchema = Joi.object<CreateTransactionInput>({
  tanggal_transaksi: Joi.string()
    .trim()
    .custom(validatePastOrTodayJakartaDate)
    .required()
    .label('Tanggal transaksi'),
  jumlah_ekor: Joi.number()
    .integer()
    .min(1)
    .max(MAX_FISH_COUNT)
    .required()
    .label('Jumlah ikan terjual (ekor)'),
  berat_kg: Joi.number()
    .min(0.01)
    .max(MAX_WEIGHT_KG)
    .custom(validateMaxTwoDecimals)
    .required()
    .label('Berat terjual (kg)'),
  harga_per_kg_rp: Joi.number()
    .integer()
    .min(1)
    .max(MAX_PRICE_PER_KG_IDR)
    .required()
    .label('Harga per kg (Rp)'),
  metode_pengambilan: Joi.string()
    .valid(...PICKUP_METHODS)
    .required()
    .label('Metode pengambilan'),
  nama_pembeli: Joi.string()
    .trim()
    .allow('')
    .max(120)
    .default('')
    .label('Nama pembeli'),
  catatan: Joi.string()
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
  alasan_pembatalan: Joi.string()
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
  metode_pengambilan: Joi.string()
    .valid(...PICKUP_METHODS)
    .optional()
    .label('Metode pengambilan'),
  status: Joi.string()
    .valid(...TRANSACTION_STATUSES)
    .optional()
    .label('Status transaksi'),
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
