const Joi = require('joi');

// Khớp enum user_role / user_status trong migrations/V1__init_schema.sql
const USER_ROLES = ['FISHERMAN', 'COLLECTOR', 'TRADER', 'ADMIN'];
const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'BANNED'];

const listUsersQuerySchema = Joi.object({
  search: Joi.string().trim().max(100).allow(''),
  role: Joi.string().valid(...USER_ROLES),
  status: Joi.string().valid(...USER_STATUSES, 'DELETED')
});

const updateUserSchema = Joi.object({
  role: Joi.string().valid(...USER_ROLES),
  status: Joi.string().valid(...USER_STATUSES)
}).or('role', 'status').messages({
  'object.missing': 'Cần truyền ít nhất role hoặc status'
});

// Bộ lọc trang Thống Kê: period cố định hoặc khoảng ngày YYYY-MM-DD (tính cả 2 đầu)
const statsQuerySchema = Joi.object({
  period: Joi.string().valid('all', 'today', '7days', '30days'),
  startDate: Joi.date().iso(),
  endDate: Joi.date().iso().when('startDate', {
    is: Joi.exist(),
    then: Joi.date().min(Joi.ref('startDate'))
  })
}).messages({
  'date.format': '{#label} phải có dạng YYYY-MM-DD',
  'date.min': 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu'
});

const agentChatSchema = Joi.object({
  conversationId: Joi.string().uuid().allow(null),
  message: Joi.string().trim().min(1).max(4000).required().messages({
    'string.empty': 'Vui lòng nhập câu hỏi cho trợ lý'
  })
});

const agentConfirmSchema = Joi.object({
  conversationId: Joi.string().uuid().required(),
  // { [mã thao tác]: true = duyệt, false = từ chối }
  decisions: Joi.object().pattern(Joi.string(), Joi.boolean()).required()
});

// source = 'body' | 'query'
const validate = (schema, source = 'body') => (req, res, next) => {
  const { error } = schema.validate(req[source], { abortEarly: false });
  if (error) {
    return res.status(400).json({
      status: 400,
      message: 'Dữ liệu không hợp lệ',
      error: error.details.map(err => err.message)
    });
  }
  next();
};

const validateUserId = (req, res, next, id) => {
  if (Joi.string().uuid().validate(id).error) {
    return res.status(400).json({ status: 400, message: 'Mã người dùng không hợp lệ' });
  }
  next();
};

module.exports = {
  listUsersQuerySchema, updateUserSchema, statsQuerySchema, agentChatSchema, agentConfirmSchema, validate, validateUserId
};
