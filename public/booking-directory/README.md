# Ambara booking address directory

The JSON files are read-only reference data. Each ISO 3166-1 country and territory has one file. Countries with sparse data may have an empty hierarchy. The application accepts manual input for locations that are missing. It has no street or house-number lookup.

- [GeoNames](https://www.geonames.org/) provides populated places, administrative divisions and postal codes under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data is filtered, matched by known administrative context and reorganized by country. The standard postal dump contains partial codes for some countries. Those country-level postal records are excluded. Outside Indonesia, a district or county suggestion represents an administrative area identified for the selected place when available.
- [Wilayah by cahya dsn](https://github.com/cahyadsn/wilayah) provides Indonesian province, city and district names and codes from Kepmendagri No. 300.2.2-2138 Tahun 2025. The bundled hierarchy is adapted from the source under the MIT license. Its copyright and license are included in `LICENSE-WILAYAH.txt`.

Use `python scripts/build-booking-directory.py --cache /path/to/source-cache` to rebuild the files. `sources.json` records the source URLs and SHA-256 digests of the downloaded inputs.
