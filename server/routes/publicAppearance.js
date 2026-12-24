/**
 * Theme of one panel (/api/public/appearance/customer | admin). No login: both
 * apps load it at startup, before anyone has signed in. Returns the theme
 * values only, never who changed them.
 */
const express = require('express');
const appearance = require('../services/appearance');

const router = express.Router();

router.get('/:panel', async (req, res) => {
  const { panel } = req.params;
  if (!appearance.isPanel(panel)) return res.status(404).json({ error: 'Unknown panel' });
  try {
    const theme = await appearance.publicTheme(panel);
    res.set('Cache-Control', 'public, max-age=60');
    return res.json({ panel, theme });
  } catch (error) {
    console.error('[public appearance]', error?.message || error);
    return res.status(500).json({ error: 'Could not load the theme' });
  }
});

module.exports = router;
