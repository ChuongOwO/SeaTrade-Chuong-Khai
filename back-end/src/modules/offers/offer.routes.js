const express = require('express');
const router = express.Router();
const offerController = require('./offer.controller');
const authMiddleware = require('../../middleware/auth.middleware');
const { createOfferSchema, counterOfferSchema, validate, validateOfferId } = require('./offer.validation');

router.use(authMiddleware);
router.param('id', validateOfferId);

// Tạo đề xuất giá mới
router.post('/', validate(createOfferSchema), offerController.createOffer);

// Chấp nhận offer
router.post('/:id/accept', offerController.acceptOffer);

// Từ chối offer
router.post('/:id/reject', offerController.rejectOffer);

// Trả giá (counter-offer)
router.post('/:id/counter', validate(counterOfferSchema), offerController.counterOffer);

module.exports = router;
