import Joi from 'joi';

export interface DeveloperUnlockInput {
  accessKey: string;
}

export const developerUnlockSchema = Joi.object<DeveloperUnlockInput>({
  accessKey: Joi.string()
    .min(1)
    .max(256)
    .custom((value: string, helpers) =>
      value.trim().length === 0 ? helpers.error('string.empty') : value,
    )
    .required()
    .label('Access key')
    .messages({
      'any.required': 'Access key is required.',
      'string.empty': 'Access key is required.',
      'string.base': 'Access key must be a string.',
      'string.max': 'Access key is too long.',
    }),
})
  .required()
  .unknown(false);
