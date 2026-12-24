/** Sidebar counts of the Customer panel (/api/nav). Rules: services/navCounts.js. */
const express = require('express');
const { auth } = require('../middleware/authMiddleware');

const router = express.Router();
router.use('/nav', auth);
require('../services/navCounts').register(router);

module.exports = router;
