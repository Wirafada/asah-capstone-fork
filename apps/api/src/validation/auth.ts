import Joi from 'joi';

const messages = {
  'any.required': '{{#label}} wajib diisi.',
  'string.empty': '{{#label}} wajib diisi.',
  'string.base': '{{#label}} harus berupa teks.',
  'string.email': 'Masukkan alamat email yang valid.',
  'string.max': '{{#label}} terlalu panjang.',
  'any.only': 'Konfirmasi kata sandi tidak cocok.',
  'object.unknown': 'Kolom {{#label}} tidak dikenali.',
  'object.base': 'Data permintaan tidak valid.',
  'password.length': 'Kata sandi harus berisi 15–128 karakter.',
};
export const emailSchema = Joi.string()
  .trim()
  .lowercase()
  .email({ tlds: { allow: false } })
  .max(254)
  .required()
  .label('Email');
export const newPasswordSchema = Joi.string()
  .custom((value: string, helpers) => {
    const length = Array.from(value).length;
    return length >= 15 && length <= 128
      ? value
      : helpers.error('password.length');
  })
  .required()
  .label('Kata sandi baru')
  .messages(messages);
const currentPassword = Joi.string().max(512).required().label('Kata sandi');
const confirmation = Joi.string()
  .valid(Joi.ref('newPassword'))
  .required()
  .label('Konfirmasi kata sandi');
const object = (keys: Joi.SchemaMap) =>
  Joi.object(keys).required().messages(messages);
export const loginSchema = object({
  email: emailSchema,
  password: currentPassword,
});
export const recoverySchema = object({ email: emailSchema });
export const changePasswordSchema = object({
  currentPassword,
  newPassword: newPasswordSchema,
  confirmPassword: confirmation,
});
export const resetPasswordSchema = object({
  token: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{43}$/)
    .required()
    .label('Tautan pemulihan')
    .messages({ 'string.pattern.base': 'Tautan pemulihan tidak valid.' }),
  newPassword: newPasswordSchema,
  confirmPassword: confirmation,
});
export const seedSchema = object({
  ADMIN_NAME: Joi.string().trim().min(1).max(100).required(),
  ADMIN_EMAIL: emailSchema,
  ADMIN_PASSWORD: newPasswordSchema,
});
