# Pack lights

A phone page that sends looks, names and photos to a 32×64 iLEDColor Bluetooth LED panel. Open it in Bluefy on iPhone, or Chrome on Android or a computer. Photos stay on the device.

- `looks.js` draws every look. Add one to `LOOKS`: `at(t)` returns a function of `(x, y)` giving palette position, brightness and white.
- `panel.js` encodes GIFs and talks to the panel.
- `live.js` builds a countdown to midnight that runs on the panel by itself.
- `app.js` is the screen, photo tools, set and battery estimate.
- `test/` finds which picture format a panel accepts.

The Bluetooth format was worked out by [set4npl/ledsign](https://github.com/set4npl/ledsign) and [zagi/iledcolor_small](https://github.com/zagi/iledcolor_small) (both MIT). Not affiliated with any panel maker.
