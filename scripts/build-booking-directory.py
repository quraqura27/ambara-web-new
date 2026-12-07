#!/usr/bin/env python3
"""Build the versioned, publicly redistributable booking address directory."""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import argparse
import io
import json
import re
import shutil
import unicodedata
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "public/booking-directory"
SOURCES = {
    "cities500.zip": "https://download.geonames.org/export/dump/cities500.zip",
    "admin1.txt": "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
    "admin2.txt": "https://download.geonames.org/export/dump/admin2Codes.txt",
    "postcodes.zip": "https://download.geonames.org/export/zip/allCountries.zip",
    "wilayah.sql": "https://raw.githubusercontent.com/cahyadsn/wilayah/d68e8d5516f969d1905d0b2940f20034becb0db7/db/wilayah.sql",
}
# The standard GeoNames dump contains partial codes for these countries.
PARTIAL_POSTCODES = {"AR", "BR", "CA", "CL", "CN", "GB", "IE", "MT", "NL"}


def download(source, cache):
    name, url = source
    target = cache / name
    if not target.exists():
        pending = target.with_suffix(target.suffix + ".partial")
        with urllib.request.urlopen(url, timeout=90) as response, pending.open("wb") as file:
            shutil.copyfileobj(response, file)
        pending.replace(target)


def tsv(path):
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as archive:
            name = next(name for name in archive.namelist() if name.endswith(".txt") and "readme" not in name.lower())
            with archive.open(name) as file:
                for line in io.TextIOWrapper(file, encoding="utf-8"):
                    yield line.rstrip("\r\n").split("\t")
    else:
        with path.open(encoding="utf-8") as file:
            for line in file:
                yield line.rstrip("\r\n").split("\t")


def clean(value):
    return " ".join(
        "".join(char for char in unicodedata.normalize("NFKD", value) if not unicodedata.combining(char))
        .casefold().replace("’", "'").split()
    )


def indonesian_province_name(value):
    name = clean(value).removeprefix("provinsi ")
    if name in {"daerah khusus ibukota jakarta", "daerah khusus jakarta", "dki jakarta", "special capital region of jakarta"}:
        return "jakarta"
    if name in {"daerah istimewa yogyakarta", "di yogyakarta", "special region of yogyakarta"}:
        return "yogyakarta"
    return name


def indonesian_city_variants(value):
    name = clean(value)
    name = re.sub(r"^kab\.?\s+", "kabupaten ", name)
    name = re.sub(r"^(kota|kabupaten) administrasi ", r"\1 ", name)
    return name, re.sub(r"^(?:kabupaten|kota) ", "", name)


def dataset(cache):
    countries = json.loads((ROOT / "lib/bookings/country-codes.json").read_text())
    by_country = {code: {"provinces": [], "cities": [], "districts": {}, "postalCodes": {}} for code in countries}
    provinces = {}
    areas = {}
    places = defaultdict(set)
    indo_province_names = {}
    indo_areas = defaultdict(set)
    indo_localities = defaultdict(set)
    indo_villages_by_name = defaultdict(set)
    indo_district_villages = defaultdict(set)
    matched_villages = defaultdict(set)
    postal = defaultdict(lambda: defaultdict(set))

    for key, name, _ascii_name, geoname in tsv(cache / "admin1.txt"):
        country = key.split(".")[0]
        if country in by_country and country != "ID":
            provinces[key] = (f"g{geoname}", name)
            by_country[country]["provinces"].append([f"g{geoname}", name])
    for key, name, _ascii_name, geoname in tsv(cache / "admin2.txt"):
        areas[key] = (f"g{geoname}", name)

    for row in tsv(cache / "cities500.zip"):
        ident, name, ascii_name, country, admin1, admin2 = (row[i] for i in (0, 1, 2, 8, 10, 11))
        if country not in by_country or country == "ID":
            continue
        code = f"g{ident}"
        province_key = f"{country}.{admin1}"
        province_id, province_name = provinces.get(province_key, ("", ""))
        by_country[country]["cities"].append([code, province_id, name])
        area_id, area_name = areas.get(f"{province_key}.{admin2}", ("", ""))
        if area_name and clean(area_name) != clean(name) and area_id != code:
            by_country[country]["districts"][code] = [[area_id, area_name]]
        for variant in {clean(name), clean(ascii_name)}:
            if variant:
                places[country, variant].add((code, admin1, clean(province_name)))

    indonesia = by_country["ID"]
    raw = (cache / "wilayah.sql").read_text(encoding="utf-8")
    for code, sql_name in re.findall(r"\('([\d.]+)','((?:[^'\\]|\\.|'')+)'\)", raw):
        name = sql_name.replace("\\'", "'").replace("''", "'").replace("\\\\", "\\")
        parts = code.split(".")
        if len(parts) == 1:
            indonesia["provinces"].append([code, name])
            indo_province_names[code] = indonesian_province_name(name)
        elif len(parts) == 2:
            indonesia["cities"].append([code, parts[0], name])
            for variant in indonesian_city_variants(name):
                indo_areas[indo_province_names[parts[0]], variant].add(code)
        else:
            city = ".".join(parts[:2])
            district = ".".join(parts[:3])
            indo_localities[city, clean(name)].add(district)
            if len(parts) == 3:
                indonesia["districts"].setdefault(city, []).append([district, name])
            else:
                indo_villages_by_name[city, clean(name)].add(code)
                indo_district_villages[district].add(code)

    for row in tsv(cache / "postcodes.zip"):
        if len(row) < 7:
            continue
        country, code, place, province_name, province_code, area_name, _area_code = row[:7]
        if country not in by_country or country in PARTIAL_POSTCODES or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 -]{0,15}", code):
            continue
        if country == "ID":
            # Postal area codes and the Ministry of Home Affairs codes are different systems.
            if area_name and re.fullmatch(r"\d{5}", code):
                province = indonesian_province_name(province_name)
                exact, bare = indonesian_city_variants(area_name)
                cities = indo_areas.get((province, exact)) or indo_areas.get((province, bare), set())
                if len(cities) != 1:
                    continue
                city = next(iter(cities))
                matches = indo_localities.get((city, clean(place)), set())
                if len(matches) == 1:
                    district = next(iter(matches))
                    postal[country][district].add(code)
                    postal[country][city].add(code)
                    villages = indo_villages_by_name.get((city, clean(place)), set())
                    if len(villages) == 1:
                        matched_villages[district].update(villages)
        else:
            candidates = places[country, clean(place)]
            matching = {
                loc for loc, admin1, name in candidates
                if (admin1 and admin1 == province_code) or (name and name == clean(province_name))
            }
            if not matching and not (province_name or province_code):
                matching = {loc for loc, _, _ in candidates}
            if len(matching) == 1:
                postal[country][next(iter(matching))].add(code)

    for country, directory in by_country.items():
        directory["provinces"].sort(key=lambda row: (clean(row[1]), row[0]))
        directory["cities"].sort(key=lambda row: (clean(row[2]), row[0]))
        directory["districts"] = {
            city: sorted(rows, key=lambda row: (clean(row[1]), row[0]))
            for city, rows in sorted(directory["districts"].items())
        }
        directory["postalCodes"] = {city: sorted(codes) for city, codes in sorted(postal[country].items())}

    indonesia["districtPostalDefaults"] = {
        district: next(iter(codes))
        for district, codes in sorted(postal["ID"].items())
        if len(codes) == 1 and matched_villages.get(district) == indo_district_villages.get(district)
        and matched_villages.get(district)
    }

    return by_country


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path, help="Directory for downloaded source archives")
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor() as pool:
        list(pool.map(lambda source: download(source, args.cache), SOURCES.items()))
    data = dataset(args.cache)
    DEST.mkdir(exist_ok=True, parents=True)
    for country, directory in data.items():
        (DEST / f"{country}.json").write_text(
            json.dumps(directory, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
    manifest = {
        "countries": len(data),
        "sources": {name: {"url": url, "sha256": sha256((args.cache / name).read_bytes()).hexdigest()} for name, url in SOURCES.items()},
    }
    (DEST / "sources.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Built {len(data)} countries and territories, {sum(len(d['cities']) for d in data.values())} localities, "
          f"{sum(len(rows) for rows in data['ID']['districts'].values())} Indonesian districts")


if __name__ == "__main__":
    main()
