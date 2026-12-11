import Joi from 'joi';
import {
  diffCalendarDaysInclusive,
  getTodayJakartaYmd,
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
  parseCalendarDate,
  sharedValidationMessages,
  SUMBER_DATA_VALUES,
  validateDateRange,
  validatePastOrTodayJakartaDate,
  type SumberData,
} from './common.js';
import { MAX_POND_LOCATION_LENGTH } from './harvest.constants.js';
import { INVENTORY_REASONS, type InventoryReason } from './inventory.js';
import {
  PICKUP_METHODS,
  TRANSACTION_STATUSES,
  type PickupMethod,
  type TransactionStatus,
} from './transaction.js';

export interface DashboardSummaryQuery {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  sumber_data?: SumberData;
}

export interface ExportTransactionsQuery {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  metode_pengambilan?: PickupMethod;
  status?: TransactionStatus;
  sumber_data?: SumberData;
}

export interface ExportHarvestsQuery {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  kolam?: string;
  sumber_data?: SumberData;
}

export interface ExportMovementsQuery {
  jenis?: InventoryReason;
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  sumber_data?: SumberData;
}

function parseDashboardDate(
  value: string,
  helpers: Joi.CustomHelpers,
): unknown {
  const checked = validatePastOrTodayJakartaDate(value, helpers);
  if (checked !== value) {
    return checked;
  }
  if (value < MIN_DASHBOARD_DATE) {
    return helpers.error('date.tooEarly');
  }
  return value;
}

export const dashboardSummaryQuerySchema = Joi.object<DashboardSummaryQuery>({
  tanggal_mulai: Joi.string()
    .trim()
    .custom(parseDashboardDate)
    .optional()
    .label('Tanggal mulai'),
  tanggal_akhir: Joi.string()
    .trim()
    .custom(parseDashboardDate)
    .optional()
    .label('Tanggal akhir'),
  sumber_data: Joi.string()
    .valid(...SUMBER_DATA_VALUES)
    .optional()
    .label('Sumber data'),
})
  .unknown(false)
  .custom((value: DashboardSummaryQuery, helpers) => {
    const rangeChecked = validateDateRange(value, helpers);
    if (rangeChecked !== value) {
      return rangeChecked;
    }
    if (
      value.tanggal_mulai &&
      diffCalendarDaysInclusive(
        value.tanggal_mulai,
        value.tanggal_akhir ?? getTodayJakartaYmd(),
      ) > MAX_DASHBOARD_SPAN_DAYS
    ) {
      return helpers.error('date.maxSpan');
    }
    return value;
  })
  .messages(sharedValidationMessages);

export const exportTransactionsQuerySchema =
  Joi.object<ExportTransactionsQuery>({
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
  })
    .unknown(false)
    .custom(validateDateRange)
    .messages(sharedValidationMessages);

export const exportHarvestsQuerySchema = Joi.object<ExportHarvestsQuery>({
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
})
  .unknown(false)
  .custom(validateDateRange)
  .messages(sharedValidationMessages);

export const exportMovementsQuerySchema = Joi.object<ExportMovementsQuery>({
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
})
  .unknown(false)
  .custom(validateDateRange)
  .messages(sharedValidationMessages);
