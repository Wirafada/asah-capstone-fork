import Joi from 'joi';
import { MAX_PRICE_PER_KG_IDR, validateMaxTwoDecimals } from './common.js';

export interface UpdateProductInput {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: number;
  minimal_pemesanan_kg: number;
  batas_stok_menipis_kg: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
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
  'number.precision': '{{#label}} maksimal 2 angka di belakang koma.',
  'object.unknown': 'Kolom {{#label}} tidak dikenali.',
  'object.base': 'Data permintaan tidak valid.',
  'whatsapp.invalid':
    'Nomor WhatsApp harus berupa nomor Indonesia valid (contoh: 6281234567890 atau 081234567890).',
};

export const updateProductSchema = Joi.object<UpdateProductInput>({
  nama_produk: Joi.string()
    .trim()
    .min(1)
    .max(120)
    .required()
    .label('Nama produk'),
  deskripsi: Joi.string()
    .trim()
    .allow('')
    .max(2000)
    .required()
    .label('Deskripsi produk'),
  harga_per_kg_rp: Joi.number()
    .integer()
    .positive()
    .max(MAX_PRICE_PER_KG_IDR)
    .required()
    .label('Harga per kilogram'),
  rata_ikan_per_kg: Joi.number()
    .custom(validateMaxTwoDecimals)
    .min(0.01)
    .max(999.99)
    .required()
    .label('Rata-rata ikan per kg'),
  minimal_pemesanan_kg: Joi.number()
    .custom(validateMaxTwoDecimals)
    .min(0.01)
    .max(9999.99)
    .required()
    .label('Minimal pemesanan'),
  batas_stok_menipis_kg: Joi.number()
    .min(0)
    .custom(validateMaxTwoDecimals)
    .max(99999999.99)
    .required()
    .label('Batas stok menipis'),
  url_foto: Joi.custom((value: unknown, helpers) => {
    if (value === null) return null;
    if (typeof value !== 'string') return helpers.error('string.base');
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (trimmed.length > 2048) {
      return helpers.error('string.max', { limit: 2048 });
    }
    const allowedSchemes =
      process.env.NODE_ENV === 'production' ? ['https'] : ['http', 'https'];
    const { error } = Joi.string()
      .uri({ scheme: allowedSchemes })
      .validate(trimmed);
    if (error) return helpers.error('string.uri');
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) {
        return helpers.error('string.uri');
      }
    } catch {
      return helpers.error('string.uri');
    }
    return trimmed;
  })
    .allow(null)
    .required()
    .label('URL foto produk'),
  nomor_whatsapp: Joi.string()
    .trim()
    .required()
    .custom((value: string, helpers) => {
      const normalized = normalizeWhatsappNumber(value);
      return normalized ?? helpers.error('whatsapp.invalid');
    })
    .label('Nomor WhatsApp'),
  alamat: Joi.string()
    .trim()
    .allow('')
    .max(500)
    .required()
    .label('Alamat toko'),
  jam_operasional: Joi.string()
    .trim()
    .allow('')
    .max(200)
    .required()
    .label('Jam operasional'),
})
  .required()
  .unknown(false)
  .messages(messages);
