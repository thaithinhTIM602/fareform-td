"""Collect attributed, dated one-way economy fare observations from public route pages."""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen


DESTINATION = Path(__file__).resolve().parents[1] / "docs" / "data" / "cash.json"
ROUTES = (
    ("JFK", "CDG"), ("JFK", "LHR"), ("JFK", "LAX"), ("JFK", "SJU"),
    ("LHR", "JFK"), ("LAX", "NRT"), ("SFO", "HNL"), ("SFO", "JFK"),
    ("LAX", "HNL"), ("SFO", "NRT"), ("SFO", "ICN"), ("SFO", "TPE"),
    ("LAX", "JFK"),
)
SOURCE = "Google Flights via FlightPowers"
HEADINGS = ["Date", "Fare", "Airline", "Stops", "Google range", "Fetched"]
FULL_DATE = r"[A-Z][a-z]{2} \d{1,2}, \d{4}"
MAX_BYTES = 2_000_000


class RoutePage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.datasets = []
        self.tables = []
        self._script = None
        self._table = None
        self._row = None
        self._cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self._script = []
        elif tag == "table":
            self._table = []
        elif tag == "tr" and self._table is not None:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_data(self, data):
        if self._script is not None:
            self._script.append(data)
        elif self._cell is not None:
            self._cell.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self._script is not None:
            try:
                item = json.loads("".join(self._script))
            except ValueError:
                item = None
            if isinstance(item, dict) and item.get("@type") == "Dataset":
                self.datasets.append(item)
            self._script = None
        elif tag in ("td", "th") and self._cell is not None:
            self._row.append(" ".join("".join(self._cell).split()))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            self._table.append(self._row)
            self._row = None
        elif tag == "table" and self._table is not None:
            self.tables.append(self._table)
            self._table = None


def parse_full_date(value):
    return datetime.strptime(value, "%b %d, %Y").date()


def observation_date(text, start, end):
    """The displayed short fetch date must fall unambiguously inside its published range."""
    candidates = set()
    for year in range(start.year, end.year + 1):
        try:
            candidate = parse_full_date(text if "," in text else f"{text}, {year}")
        except ValueError:
            continue
        if start <= candidate <= end:
            candidates.add(candidate)
    return candidates.pop() if len(candidates) == 1 else None


def parse_route(html, origin, destination, url, today):
    page = RoutePage()
    page.feed(html)
    page.close()
    dataset = next((item for item in page.datasets if item.get("url") == url
                    and f"({origin}-{destination})" in item.get("name", "")), None)
    description = dataset.get("description", "") if dataset else ""
    if not all(token in description for token in
               ("one-way economy fare for one adult", "Google Flights", "in US dollars")):
        raise ValueError("route, cabin, passenger count or currency could not be confirmed")
    window = re.search(rf"fetched between ({FULL_DATE}) and ({FULL_DATE})", description)
    single = re.search(rf"fetched on ({FULL_DATE})", description) if not window else None
    if not window and not single:
        raise ValueError("missing observation window")
    start, end = (map(parse_full_date, window.groups()) if window
                  else (parse_full_date(single[1]), parse_full_date(single[1])))
    if start > end or (end - start).days > 366:
        raise ValueError("unexpected observation window")
    table = next((table for table in page.tables if table and table[0] == HEADINGS), None)
    if table is None:
        raise ValueError("dated one-way fare table missing")

    records = []
    for row in table[1:]:
        if len(row) != len(HEADINGS):
            continue
        departure, fare, airline, stops_text, _, fetched = row
        amount = re.fullmatch(r"\$((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)", fare)
        if not amount or not airline or airline in {"—", "–", "-"}:
            continue
        try:
            travel = parse_full_date(departure)
        except ValueError:
            continue
        observed = observation_date(fetched, start, end)
        cash = float(amount[1].replace(",", ""))
        if not observed or observed > min(today, travel) or cash <= 0:
            continue
        stop_count = re.fullmatch(r"(\d+) stops?", stops_text.lower())
        stops = int(stop_count[1]) if stop_count else None
        if stops_text.lower() in ("nonstop", "non-stop"):
            stops = 0
        records.append({
            "from": origin, "to": destination, "date": travel.isoformat(), "cabin": "Economy",
            "cash": int(cash) if cash.is_integer() else cash, "airline": airline, "stops": stops,
            "observed": observed.isoformat(), "source": SOURCE, "url": url,
        })
    if not records:
        raise ValueError("no positively priced, dated observations")
    return records


def fetch_route(route):
    origin, destination = route
    url = f"https://flightpowers.com/flights/{origin.lower()}-to-{destination.lower()}"
    request = Request(url, headers={"User-Agent": "FareformTD/1.0 (dated public fare references)",
                                    "Accept": "text/html"})
    with urlopen(request, timeout=15) as response:
        if response.geturl().rstrip("/") != url or response.headers.get_content_type() != "text/html":
            raise ValueError("unexpected response")
        content = response.read(MAX_BYTES + 1)
        if len(content) > MAX_BYTES:
            raise ValueError("page exceeds size limit")
        html = content.decode(response.headers.get_content_charset() or "utf-8")
    return parse_route(html, origin, destination, url, datetime.now(timezone.utc).date())


def record_key(record):
    return tuple(record[field] for field in ("from", "to", "date", "cabin", "source", "observed"))


def main():
    existing = json.loads(DESTINATION.read_text(encoding="utf-8")) if DESTINATION.exists() else []
    if not isinstance(existing, list):
        raise ValueError("existing cash data must be an array")
    merged = {record_key(record): record for record in existing}
    succeeded = 0
    with ThreadPoolExecutor(max_workers=2) as executor:
        jobs = [(route, executor.submit(fetch_route, route)) for route in ROUTES]
        for (origin, destination), future in jobs:
            try:
                records = future.result()
            except (URLError, OSError, ValueError) as error:
                print(f"{origin} to {destination}: kept earlier observations ({error})", file=sys.stderr)
                continue
            succeeded += 1
            merged.update((record_key(record), record) for record in records)
            print(f"{origin} to {destination}: read {len(records)} dated prices")

    if not succeeded:
        print("No route table could be read. Earlier observations were preserved.", file=sys.stderr)
        return 0 if existing else 1
    ordered = sorted(merged.values(), key=lambda row: (
        row["from"], row["to"], row["date"], row["cabin"],
        -date.fromisoformat(row["observed"]).toordinal(), row["source"],
    ))
    payload = json.dumps(ordered, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if not DESTINATION.exists() or DESTINATION.read_text(encoding="utf-8") != payload:
        DESTINATION.parent.mkdir(parents=True, exist_ok=True)
        temporary = DESTINATION.with_suffix(".json.tmp")
        temporary.write_text(payload, encoding="utf-8")
        temporary.replace(DESTINATION)
    print(f"{len(ordered)} total cash observations")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
