/** Lỗi kèm mã HTTP, errorMiddleware dùng statusCode để trả về client. */
const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

module.exports = httpError;
