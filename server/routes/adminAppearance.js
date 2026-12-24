/**
 * Admin panel Customization (/api/admin/appearance): colours and noise of the
 * Customer and Admin panels. Founder only (platform.appearance.manage), and
 * locked behind the person's own password. Rules: services/appearance.js.
 *
 * A locked page answers 403 APPEARANCE_LOCKED, never 401: the login session is
 * still fine, and the admin panel signs people out on 401.
 */
const { Users } = require('../models');
const appearance = require('../services/appearance');
const audit = require('../services/audit');
const { confirmPassword } = require('../services/stepUp');
const passwordAttempts = require('../services/passwordAttempts');

const PANEL_NAMES = { customer: 'Customer panel', admin: 'Admin panel' };
const LOCKED_OUT = `Too many wrong passwords. Try again in ${passwordAttempts.LOCK_MINUTES} minutes.`;

module.exports = function registerAdminAppearanceRoutes(router, { permit, fail }) {
  const can = permit('platform.appearance.manage');
  const handle = (fn) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await fn(req, res);
    } catch (error) {
      fail(res, error);
    }
  };
  const me = (req) => Users.findOne({ id: req.user.id }, { _id: 0 }).lean();

  const unlocked = async (req, res, next) => {
    try {
      const user = await me(req);
      if (user && appearance.isUnlocked(req.get('x-appearance-unlock'), req, Number(user.token_version || 0))) return next();
      return res.status(403).json({ error: 'Enter your password to open Customization.', code: 'APPEARANCE_LOCKED' });
    } catch (error) {
      return fail(res, error);
    }
  };
  const panelParam = (req, res, next) => (appearance.isPanel(req.params.panel) ? next() : res.status(404).json({ error: 'Unknown panel' }));
  const log = (event, req, panel, summary, meta) => audit.record(event, { req, targetType: 'platform_appearance', targetId: panel, summary, meta });

  // Wrong passwords use the account's one shared counter (passwordAttempts.js):
  // the 5th locks password checks, sign-in included, for 15 minutes.
  router.post('/appearance/unlock', can, handle(async (req, res) => {
    const user = await me(req);
    const refused = await confirmPassword(user, { password: req.body?.password }, req);
    if (refused) {
      if (refused.body.code !== 'PASSWORD_REQUIRED') {
        await log(audit.EVENTS.APPEARANCE_UNLOCK_FAILED, req, null, 'Wrong password on the Customization page', { reason: refused.body.code });
      }
      return res.status(refused.status).json(refused.body.code === 'ACCOUNT_LOCKED' ? { ...refused.body, error: LOCKED_OUT } : refused.body);
    }
    // The password was the only thing to check here. Refused when parallel
    // guesses locked the account meanwhile.
    if (!(await passwordAttempts.recordPasswordSuccess(user))) return res.status(423).json({ error: LOCKED_OUT, code: 'ACCOUNT_LOCKED' });
    return res.json(appearance.issueUnlockToken(user, req));
  }));

  router.get('/appearance', can, unlocked, handle(async (req, res) => {
    res.json(await appearance.allSettings());
  }));

  router.put('/appearance/:panel', can, panelParam, unlocked, handle(async (req, res) => {
    const { panel } = req.params;
    const theme = appearance.validateTheme(req.body);
    const before = await appearance.publicTheme(panel);
    const settings = await appearance.saveTheme(panel, theme, req.user.id);
    await log(audit.EVENTS.APPEARANCE_UPDATED, req, panel, `${PANEL_NAMES[panel]} theme changed`, { from: before, to: theme });
    res.json({ panel, settings });
  }));

  router.post('/appearance/:panel/reset', can, panelParam, unlocked, handle(async (req, res) => {
    const { panel } = req.params;
    const before = await appearance.publicTheme(panel);
    const settings = await appearance.saveTheme(panel, { ...appearance.DEFAULT_THEME }, req.user.id);
    await log(audit.EVENTS.APPEARANCE_RESET, req, panel, `${PANEL_NAMES[panel]} theme reset to default`, { from: before });
    res.json({ panel, settings });
  }));
};
