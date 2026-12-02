const Joi = require('joi');

// Giới hạn để giá x khối lượng không vượt cột NUMERIC(15,2)
const MAX_PRICE_PER_KG = 100000000;
const MAX_QUANTITY_KG = 99999;

const price = Joi.number().min(1).max(MAX_PRICE_PER_KG).precision(2).messages({
  'any.required': 'Vui lòng nhập giá đề xuất (đ/kg)',
  'number.base': 'Giá đề xuất phải là số',
  'number.min': 'Giá đề xuất phải từ 1 đ/kg',
  'number.max': 'Giá đề xuất quá lớn',
});
const quantity = Joi.number().min(0.01).max(MAX_QUANTITY_KG).precision(2).messages({
  'any.required': 'Vui lòng nhập khối lượng (kg)',
  'number.base': 'Khối lượng phải là số',
  'number.min': 'Khối lượng phải lớn hơn 0',
  'number.max': 'Khối lượng quá lớn',
});
const message = Joi.string().trim().max(1000).allow(null, '');

const createOfferSchema = Joi.object({
  conversation_id: Joi.string().uuid().required(),
  batch_id: Joi.string().uuid().required(),
  seller_id: Joi.string().uuid().required(),
  quantity_kg: quantity.required(),
  price_per_kg: price.required(),
  message,
});

const counterOfferSchema = Joi.object({
  quantity_kg: quantity.allow(null),
  price_per_kg: price.required(),
  message,
});

const validate = (schema) => (req, res, next) => {
  const { error, value } = schema.validate(req.body ?? {}, { abortEarly: false, allowUnknown: true });
  if (error) {
    const details = error.details.map((detail) => detail.message);
    return res.status(400).json({ status: 400, message: details.join('. '), error: details });
  }
  req.body = value;
  next();
};

const validateOfferId = (req, res, next, id) => {
  if (Joi.string().uuid().validate(id).error) {
    return res.status(400).json({ status: 400, message: 'Mã đề xuất không hợp lệ' });
  }
  next();
};

module.exports = { createOfferSchema, counterOfferSchema, validate, validateOfferId };
