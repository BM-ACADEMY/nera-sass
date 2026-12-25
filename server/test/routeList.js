/**
 * Every route of the running app with the checks in front of it, for
 * plan-access-routes.test.js. Must be required before server.js: Express 5
 * does not keep the path a router was mounted on, so it is noted here.
 */
const Router = require('router');

const proto = Router.prototype;
const realUse = proto.use;
proto.use = function use(...args) {
  const before = this.stack.length;
  const result = realUse.apply(this, args);
  const paths = typeof args[0] === 'string' ? [args[0]] : Array.isArray(args[0]) && typeof args[0][0] === 'string' ? args[0] : ['/'];
  for (const layer of this.stack.slice(before)) layer.mountPaths = paths;
  return result;
};

const join = (a, b) => `${a}/${b}`.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
const covers = (base, path) => base === '/' || path === base || path.startsWith(`${base}/`);

/** [{ method, path, checks: [fn...] }]: checks holds the middlewares that run before the handler. */
function listRoutes(app) {
  const routes = [];
  const walk = (stack, prefix, inherited) => {
    const passed = []; // { base, fn } of use() layers met so far on this level
    for (const layer of stack) {
      if (layer.route) {
        const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
        for (const own of paths) {
          const path = own instanceof RegExp ? String(own) : join(prefix, String(own));
          const before = passed.filter((p) => covers(p.base, path)).map((p) => p.fn);
          for (const method of Object.keys(layer.route.methods)) {
            const fns = layer.route.stack.filter((l) => !l.method || l.method === method).map((l) => l.handle);
            routes.push({ method: method.toUpperCase(), path, checks: [...inherited, ...before, ...fns] });
          }
        }
      } else {
        for (const mount of layer.mountPaths || ['/']) {
          const base = join(prefix, mount);
          if (Array.isArray(layer.handle?.stack)) walk(layer.handle.stack, base, [...inherited, ...passed.filter((p) => covers(p.base, base)).map((p) => p.fn)]);
          else passed.push({ base, fn: layer.handle });
        }
      }
    }
  };
  walk((app.router || app._router).stack, '/', []);
  return routes;
}

module.exports = { listRoutes };
