# Fareform

[Open the calculator](https://thaithinhtim602.github.io/fareform-td/)

Compare one traveler's one-way award with a cash fare in USD. Fareform shows cash saved after fees, value per airline mile or bank point, and the effect of a hypothetical transfer bonus. Change the target, base ratio, minimum transfer and transfer increment to match your account. Orbit view lets you rotate the selected route on a globe.

## Prices

Each published award links to a dated observation from the airline, PointsYeah or AwardTool. Cash records link to Google Flights or to a dated Google Flights observation published by FlightPowers. The closest departure within seven days can serve as an estimate for the same airport pair and cabin. Routes without a comparable quote open directly in Google Flights. A published observation does not guarantee bookable inventory.

GitHub Pages serves the files in `docs/`. The daily Pages workflow refreshes supported public observations and retains their original dates. The browser can also look up a published economy route table when you search for a flight. Rate calculations run on the device.

## Run locally

From the repository directory, run `python3 -m http.server 8000 --directory docs` and open `http://localhost:8000/`. Run `node scripts/check.cjs` to check the sample calculation and data integrity.

Airport names and coordinates come from [OurAirports](https://ourairports.com/data/). Coastlines come from [Natural Earth](https://www.naturalearthdata.com/). The bundled font licenses are in `docs/assets/fonts/`.
