const crypto = require('crypto');

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

const generateResetToken = () => crypto.randomBytes(32).toString('hex');

const hashSecret = (secret) => crypto.createHash('sha256').update(secret).digest('hex');

const matchesHash = (secret, storedHash) =>
  crypto.timingSafeEqual(Buffer.from(hashSecret(secret)), Buffer.from(storedHash));

module.exports = { generateOtp, generateResetToken, hashSecret, matchesHash };
