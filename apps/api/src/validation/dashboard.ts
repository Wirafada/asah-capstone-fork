import Joi from 'joi';
import {
  diffCalendarDaysInclusive,
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
  parseCalendarDate,
  sharedValidationMessages,
  validateDateRange,
  validatePastOrTodayJakartaDate,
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
  dateFrom?: string;
  dateTo?: string;
}

export interface ExportTransactionsQuery {
  dateFrom?: string;
  dateTo?: string;
  pickupMethod?: PickupMethod;
  status?: TransactionStatus;
}

export interface ExportHarvestsQuery {
  dateFrom?: string;
  dateTo?: string;
  pondLocation?: string;
}

export interface ExportMovementsQuery {
  reason?: InventoryReason;
  dateFrom?: string;
  dateTo?: string;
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
  dateFrom: Joi.string()
    .trim()
    .custom(parseDashboardDate)
    .optional()
    .label('Tanggal mulai'),
  dateTo: Joi.string()
    .trim()
    .custom(parseDashboardDate)
    .optional()
    .label('Tanggal akhir'),
})
  .unknown(false)
  .custom((value: DashboardSummaryQuery, helpers) => {
    const rangeChecked = validateDateRange(value, helpers);
    if (rangeChecked !== value) {
      return rangeChecked;
    }
    if (
      value.dateFrom &&
      value.dateTo &&
      diffCalendarDaysInclusive(value.dateFrom, value.dateTo) >
        MAX_DASHBOARD_SPAN_DAYS
    ) {
      return helpers.error('date.maxSpan');
    }
    return value;
  })
  .messages(sharedValidationMessages);

export const exportTransactionsQuerySchema =
  Joi.object<ExportTransactionsQuery>({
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
  })
    .unknown(false)
    .custom(validateDateRange)
    .messages(sharedValidationMessages);

export const exportHarvestsQuerySchema = Joi.object<ExportHarvestsQuery>({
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
    .max(MAX_POND_LOCATION_LENGTH)
    .optional()
    .label('Lokasi kolam'),
})
  .unknown(false)
  .custom(validateDateRange)
  .messages(sharedValidationMessages);

export const exportMovementsQuerySchema = Joi.object<ExportMovementsQuery>({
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
})
  .unknown(false)
  .custom(validateDateRange)
  .messages(sharedValidationMessages);
