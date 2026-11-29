// The engine's index: the app's own host layer for the desktop profile.
//
// The window's page is DSH Web's front end. That bundle owns the webserver's
// fallback seat — the responder for every request no named route matches — and
// with it the launch-token exchange: `frontend-static` calls
// `ctx.connection.authorizeIndex` on every index response, so the one-time
// launch token becomes the Host cookie the window carries afterwards.
//
// Registering a second fallback here would throw ("webserver: fallback
// already registered"), so this plugin claims no route and no seat. What the
// engine still owns is the profile layer: the host rows in `cordis.patch.yml`
// and the agent presets in `preset-*.patch.yml`, where DS Bot turns off the
// tools it replaces with its own and keeps the group Goal.

export const name = 'dsbot-engine'
export const inject = ['connection']

export function apply(ctx) {
  // The plugin carries no behaviour of its own: it exists for the profile
  // layer it contributes through its bundle patch. It declares `connection` so
  // the Host's browser authority is up before the profile settles; the
  // launch-token exchange itself runs in the front end's fallback seat.
  ctx.effect(() => {
    if (ctx.connection === undefined) throw new Error('dsbot-engine: the connection service is missing')
  }, 'dsbot-engine: host layer ready')
}
