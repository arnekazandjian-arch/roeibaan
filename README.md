# KSports Roeien

Roeitrainingen maken en roeien op een Woodrower (of een andere roeier met bluetooth FTMS).

- Computer: download alles en dubbelklik `index.html` en open in Chrome of Edge.
- Android: zet `index.html` en de mappen `stijl` en `3d` en `roeien.js` op een https-adres (bv. GitHub Pages) en open dat in Chrome.
- iPhone: zelfde https-adres, in de app Bluefy (Safari kan geen bluetooth).

Testen: `node test.js` (heeft Playwright nodig).

# KSports Fietsen

Aparte app in `fietsen/` voor de FitBike Race 4: trainingen op watt en trapfrequentie, de weerstand draai je zelf. Werkt ook met andere fietsen die bluetooth FTMS, Cycling Power of Cadence sturen.

Openen zoals hierboven, maar dan `fietsen/index.html` (de map `stijl` moet ernaast blijven staan). Online staat hij op hetzelfde adres met `/fietsen/` erachter.

Testen: `node fietsen/test.js`.
