import Joi from 'joi';

export interface UpdateProductInput {
  name: string;
  description: string;
  pricePerKgIdr: number;
  avgFishPerKg: number;
  minOrderKg: number;
  lowStockThresholdKg: number;
  imageUrl: string | null;
  whatsappNumber: string;
  storeAddress: string;
  operatingHours: string;
}

export function normalizeWhatsappNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  const withoutPlus = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  const normalized = withoutPlus.startsWith('0')
    ? `62${withoutPlus.slice(1)}`
    : withoutPlus;
  return /^62[0-9]{7,13}$/.test(normalized) ? normalized : null;
}

const messages = {
  'any.required': '{{#label}} wajib diisi.',
  'string.empty': '{{#label}} wajib diisi.',
  'string.base': '{{#label}} harus berupa teks.',
  'string.min': '{{#label}} minimal {{#limit}} karakter.',
  'string.max': '{{#label}} maksimal {{#limit}} karakter.',
  'string.uri': '{{#label}} harus berupa URL http atau https yang valid.',
  'number.base': '{{#label}} harus berupa angka.',
  'number.integer': '{{#label}} harus berupa bilangan bulat.',
  'number.positive': '{{#label}} harus lebih besar dari 0.',
  'number.min': '{{#label}} tidak boleh kurang dari {{#limit}}.',
  'number.max': '{{#label}} melebihi batas maksimum.',
  'number.unsafe': '{{#label}} melebihi batas aman.',
  'object.unknown': 'Kolom {{#label}} tidak dikenali.',
  'object.base': 'Data permintaan tidak valid.',
  'whatsapp.invalid':
    'Nomor WhatsApp harus berupa nomor Indonesia valid (contoh: 6281234567890 atau 081234567890).',
};

export const updateProductSchema = Joi.object<UpdateProductInput>({
  name: Joi.string().trim().min(1).max(120).required().label('Nama produk'),
  description: Joi.string()
    .trim()
    .allow('')
    .max(2000)
    .required()
    .label('Deskripsi produk'),
  pricePerKgIdr: Joi.number()
    .integer()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .required()
    .label('Harga per kilogram'),
  avgFishPerKg: Joi.number()
    .precision(2)
    .min(0.01)
    .max(999.99)
    .required()
    .label('Rata-rata ikan per kg'),
  minOrderKg: Joi.number()
    .precision(2)
    .min(0.01)
    .max(9999.99)
    .required()
    .label('Minimal pemesanan'),
  lowStockThresholdKg: Joi.number()
    .min(0)
    .precision(2)
    .max(99999999.99)
    .required()
    .label('Batas stok menipis'),
  imageUrl: Joi.custom((value: unknown, helpers) => {
    if (value === null) return null;
    if (typeof value !== 'string') return helpers.error('string.base');
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (trimmed.length > 2048) {
      return helpers.error('string.max', { limit: 2048 });
    }
    const { error } = Joi.string()
      .uri({ scheme: ['http', 'https'] })
      .validate(trimmed);
    return error ? helpers.error('string.uri') : trimmed;
  })
    .allow(null)
    .required()
    .label('URL foto produk'),
  whatsappNumber: Joi.string()
    .trim()
    .required()
    .custom((value: string, helpers) => {
      const normalized = normalizeWhatsappNumber(value);
      return normalized ?? helpers.error('whatsapp.invalid');
    })
    .label('Nomor WhatsApp'),
  storeAddress: Joi.string()
    .trim()
    .allow('')
    .max(500)
    .required()
    .label('Alamat toko'),
  operatingHours: Joi.string()
    .trim()
    .allow('')
    .max(200)
    .required()
    .label('Jam operasional'),
})
  .required()
  .unknown(false)
  .messages(messages);
