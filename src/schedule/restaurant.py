import sys
import time
from datetime import date
from html.parser import HTMLParser

import requests
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException


class MenuParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meals = []
        self._tag = None
        self._text = []

    def handle_starttag(self, tag, attrs):
        if tag in ("h2", "h4", "li"):
            self._tag = tag
            self._text = []

    def handle_data(self, data):
        if self._tag:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag != self._tag:
            return
        self._tag = None
        text = " ".join("".join(self._text).split())
        if not text:
            return
        if tag == "h2":
            self.meals.append({"label": text, "groups": []})
        elif tag == "h4" and self.meals:
            self.meals[-1]["groups"].append({"title": text, "dishes": []})
        elif tag == "li" and self.meals and self.meals[-1]["groups"]:
            self.meals[-1]["groups"][-1]["dishes"].append(text)


def parse_menu(content: bytes, restaurant_id: str) -> dict:
    root = ElementTree.fromstring(content)
    days = {}
    for restaurant in root.iter("resto"):
        if restaurant.get("id") != restaurant_id:
            continue
        for menu in restaurant.iter("menu"):
            try:
                day = date.fromisoformat(menu.get("date", ""))
            except ValueError:
                continue
            parser = MenuParser()
            parser.feed(menu.text or "")
            parser.close()
            days[day] = parser.meals
    return days


def fetch_menu(restaurant: dict, user_agent: str) -> dict | None:
    retries = restaurant["retry_attempts"]
    last_error = None
    with requests.Session() as session:
        session.headers.update({"User-Agent": user_agent})
        for attempt in range(retries):
            try:
                response = session.get(
                    restaurant["feed_url"], timeout=restaurant["request_timeout_seconds"]
                )
                response.raise_for_status()
                return parse_menu(response.content, restaurant["restaurant_id"])
            except (
                requests.RequestException,
                ElementTree.ParseError,
                DefusedXmlException,
            ) as error:
                last_error = error
            if attempt < retries - 1:
                time.sleep(restaurant["retry_delay_seconds"])
    print(f"Restaurant menu unavailable: {last_error}", file=sys.stderr)
    return None


def capitalize(text: str) -> str:
    return text[:1].upper() + text[1:]


def upcoming_menu(days: dict, today: date, max_days: int, labels: dict, separator: str) -> list:
    upcoming = []
    for day in sorted(d for d in days if d >= today)[:max_days]:
        meals = days[day]
        rows = []
        notes = []
        for meal in meals:
            for group in meal["groups"]:
                if not group["dishes"]:
                    notes.append(group["title"])
                    continue
                title = (
                    labels["meal_group"].format(
                        meal=capitalize(meal["label"]), group=group["title"]
                    )
                    if len(meals) > 1
                    else group["title"]
                )
                rows.append({"title": title, "dishes": capitalize(separator.join(group["dishes"]))})
        if not rows and not notes:
            continue
        if not rows and upcoming and not upcoming[-1]["rows"] and upcoming[-1]["notes"] == notes:
            continue
        upcoming.append({"date": day, "today": day == today, "rows": rows, "notes": notes})
    return upcoming
