#!/usr/bin/env python3
"""Refresh the public, dated one-way award observations used by Fareform."""

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen


CATALOG = Path(__file__).resolve().parents[1] / "docs" / "data" / "awards.json"
BASE_URL = "https://www.awardtool.com/award-flights/"
SOURCES = (
    ("LAX", "NRT", "Economy", "los-angeles-lax-to-tokyo-nrt/economy"),
    ("SFO", "SGN", "Economy", "san-francisco-sfo-to-ho-chi-minh-city-sgn/economy"),
    ("SFO", "HNL", "Economy", "san-francisco-sfo-to-honolulu-hnl/economy"),
    ("JFK", "CDG", "Economy", "new-york-jfk-to-paris-cdg/economy"),
    ("JFK", "LHR", "Economy", "new-york-jfk-to-london-lhr/economy"),
    ("LHR", "JFK", "Economy", "london-lhr-to-new-york-jfk/economy"),
    ("JFK", "LAX", "Economy", "new-york-jfk-to-los-angeles-lax/economy"),
    ("JFK", "SJU", "Economy", "new-york-jfk-to-san-juan-sju/economy"),
    ("SFO", "HND", "Economy", "san-francisco-sfo-to-tokyo-hnd/economy"),
    ("SFO", "HND", "Business", "san-francisco-sfo-to-tokyo-hnd/business-class"),
)
# Only import programs covered by the catalog. Names in the records come from the source.
PROGRAM_CODES = frozenset("AA AC AF AM AS AV AY B6 BA BR CX DL EK EY IB JL KL QF QR SQ TK UA VA VS WN".split())
INTEGER = r"(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)"
PRICE = re.compile(rf"({INTEGER})\s*(?:pts|points|miles|Avios)\s*\+\s*\$((?:0|{INTEGER})\.\d{{2}})", re.I)
KEY_FIELDS = ("from", "to", "date", "cabin", "program", "miles", "fees", "stops", "source")
MAX_BYTES = 2_000_000
MAX_SNAPSHOTS = 300


class ExamplesTable(HTMLParser):
    """Capture only AwardTool's example rows and their own observation timestamps."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active = False
        self.found = False
        self.headers = []
        self.rows = []
        self.cells = []
        self.cell = None
        self.row_date = None
        self.observed = None
        self.query = {}

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "table":
            self.active = "aw-examples-table" in attrs.get("class", "").split()
            self.found |= self.active
        if not self.active:
            return
        if tag == "tr":
            self.cells, self.cell = [], None
            self.row_date = attrs.get("data-departure")
            self.observed, self.query = None, {}
        elif tag in ("th", "td"):
            self.cell = []
        elif tag == "time" and "T" in attrs.get("datetime", ""):
            self.observed = attrs["datetime"]
        elif tag == "a" and attrs.get("data-cta") == "example_row":
            link = urlsplit(attrs.get("href", ""))
            if link.path == "/flight":
                self.query = parse_qs(link.query)

    def handle_data(self, value):
        if self.active and self.cell is not None:
            self.cell.append(value)

    def handle_endtag(self, tag):
        if not self.active:
            return
        if tag in ("th", "td") and self.cell is not None:
            self.cells.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr":
            if not self.row_date:
                self.headers = self.cells
            elif len(self.cells) == len(self.headers):
                fields = dict(zip(self.headers, self.cells))
                self.rows.append((fields, self.row_date, self.observed, self.query))
        elif tag == "table":
            self.active = False


def observations(html, source, today):
    origin, destination, cabin, slug = source
    table = ExamplesTable()
    table.feed(html)
    required = {"Departure", "Program", "Points + taxes", "Observed (UTC)", "Stops"}
    if (not table.found or not required.issubset(table.headers)
            or "carrier fees in USD" not in html or "one way, per traveler" not in html):
        raise ValueError("Expected one-way USD example table is missing")

    records = []
    for cells, travel_date, observed, query in table.rows:
        expected = {"from": origin, "to": destination, "cabins": cabin,
                    "flightWay": "oneway", "pax": "1", "oneWayDateOnly": travel_date}
        if any(query.get(key) != [value] for key, value in expected.items()):
            continue
        codes = query.get("programs", [])
        if len(codes) != 1 or codes[0] not in PROGRAM_CODES:
            continue
        price = PRICE.fullmatch(cells["Points + taxes"])
        if not price or not cells["Program"] or "mixed cabin" in " ".join(cells.values()).lower():
            continue
        try:
            departure = date.fromisoformat(travel_date)
            seen = datetime.fromisoformat((observed or "").replace("Z", "+00:00"))
            if seen.utcoffset() != timedelta(0):
                continue
        except ValueError:
            continue
        if not (today - timedelta(days=35) <= seen.date() <= today <= departure <= today + timedelta(days=366)):
            continue
        stop_text = cells["Stops"].lower()
        if stop_text == "nonstop":
            stops = 0
        else:
            count = re.fullmatch(r"(\d+) stops?", stop_text)
            stops = int(count[1]) if count else None
        record = {
            "from": origin, "to": destination, "date": travel_date, "cabin": cabin,
            "program": cells["Program"], "miles": int(price[1].replace(",", "")),
            "fees": float(Decimal(price[2].replace(",", ""))), "stops": stops,
            "observed": seen.isoformat(timespec="seconds").replace("+00:00", "Z"),
            "source": "AwardTool", "url": BASE_URL + slug,
        }
        signature = json.dumps([record[field] for field in KEY_FIELDS], ensure_ascii=True)
        digest = hashlib.sha256(signature.encode()).hexdigest()[:16]
        records.append({"id": "at-" + digest, **record})
    return records


def fetch(source, today):
    url = BASE_URL + source[3]
    request = Request(url, headers={"User-Agent": "TD-Fareform/1.0 (published award observations)"})
    with urlopen(request, timeout=12) as response:
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES or response.headers.get_content_type() != "text/html":
            raise ValueError("Unexpected source response")
    return observations(body.decode("utf-8"), source, today)


def merge(existing, fresh, today):
    # Handpicked snapshots keep their identifiers, source links, and original observation time.
    curated = [row for row in existing if not row["id"].startswith("at-")]
    known = {tuple(row[field] for field in KEY_FIELDS) for row in curated}
    snapshots = {}
    for row in [*existing, *fresh]:
        if not row["id"].startswith("at-") or row["date"] < today.isoformat():
            continue
        key = tuple(row[field] for field in KEY_FIELDS)
        if key in known:
            continue
        previous = snapshots.get(key)
        if previous is None or previous["observed"] < row["observed"]:
            snapshots[key] = row
    newest = sorted(snapshots.values(), key=lambda row: (row["observed"], row["id"]), reverse=True)
    return curated + sorted(newest[:MAX_SNAPSHOTS], key=lambda row: (row["date"], row["id"]))


def save(rows):
    fd, temporary = tempfile.mkstemp(prefix=".awards-", dir=CATALOG.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(rows, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
        os.chmod(temporary, 0o644)
        os.replace(temporary, CATALOG)
    finally:
        Path(temporary).unlink(missing_ok=True)


def main():
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--dry-run", action="store_true", help="Check the sources without writing the catalog")
    args = arguments.parse_args()
    today = datetime.now(timezone.utc).date()
    existing = json.loads(CATALOG.read_text(encoding="utf-8"))
    fresh = []
    successes = 0
    for source in SOURCES:
        try:
            found = fetch(source, today)
            successes += 1
            fresh.extend(found)
            print(f"{source[0]}–{source[1]} {source[2]}: {len(found)} eligible dated rows")
        except (OSError, ValueError) as error:
            print(f"{source[0]}–{source[1]} {source[2]}: {error}", file=sys.stderr)
            if isinstance(error, HTTPError) and error.code in (403, 429):
                break
    if successes == 0:
        print("All sources failed; retained existing observations.", file=sys.stderr)
        return 1
    combined = merge(existing, fresh, today)
    if combined != existing and not args.dry_run:
        save(combined)
    print(f"{len(combined)} observations; {successes}/{len(SOURCES)} sources read.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
