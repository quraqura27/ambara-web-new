"""Read the public tracking views using an installed Chromium and Playwright."""
import json
import os
import re
import sys
from urllib.parse import urlsplit

from playwright.sync_api import TimeoutError, sync_playwright

PORTALS = {
    "157": "https://www.qrcargo.com/s/track-your-shipment",
    "603": "https://srilankancargo.ibsplc.aero/icargoneoportal/app/main/#/app",
    "232": "https://www.maskargo.com/en/shipment-tracking.html",
}


def qatar(page, prefix, serial):
    page.locator("input[data-id=docprefix]:visible").fill(prefix)
    page.locator("input[data-id=docawb]:visible").fill(serial)
    page.get_by_role("button", name="Track Shipment(s)", exact=True).click()
    page.get_by_text("Tracking Details", exact=True).last.wait_for()
    page.get_by_text(f"{prefix}-{serial}", exact=False).last.wait_for()
    body = page.locator("body").inner_text()
    start = body.index(f"{prefix}-{serial} (")
    end = body.index("Flight Schedules information", start)
    return body[start:end]


def srilankan(page, prefix, serial):
    page.get_by_role("link", name="Track Shipments", exact=True).press("Enter")
    page.locator("#shipmentValue").fill(f"{prefix}-{serial}")
    page.get_by_role("button", name="Next", exact=True).press("Enter")
    page.get_by_text(f"{prefix}-{serial}", exact=True).last.wait_for()
    activity = page.get_by_role("button").filter(has_text="Activity View")
    activity.wait_for()
    page.get_by_text(re.compile(r"^Departure:")).first.wait_for()
    tracking = page.locator("body").inner_text()
    activity.press("Enter")
    page.get_by_text("AWB Activity Timeline", exact=True).wait_for()
    page.get_by_text("Station:", exact=True).wait_for()
    timeline = page.locator("body").inner_text().split("AWB Activity Timeline", 1)[1]
    # Keep the flight labels and activity timeline. The shipment banner can contain PII.
    return tracking.split("Activity View", 1)[1] + "\n" + timeline


def maskargo(page, prefix, serial):
    customize = page.get_by_text("Customise cookies", exact=True)
    try:
        customize.click(timeout=5000)
    except TimeoutError:
        pass
    else:
        page.get_by_text("Save preference", exact=True).click()
    page.get_by_role("textbox", name="Prefix", exact=True).fill(prefix)
    page.get_by_role("textbox", name="AWB Number", exact=True).fill(serial)
    page.get_by_role("button", name="Shipment Tracking", exact=True).click()
    page.get_by_role("button", name="View Full History", exact=True).click()
    page.get_by_role("button", name="Show Less", exact=True).wait_for()
    body = page.locator("body").inner_text()
    return body[body.index("Shipment Details"):body.index("Importance Notices")]


def main(mawb):
    prefix, serial = mawb.split("-")
    parser = {"157": qatar, "603": srilankan, "232": maskargo}[prefix]
    proxy = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY")
    proxy_url = urlsplit(proxy) if proxy else None
    settings = {"server": f"{proxy_url.scheme}://{proxy_url.netloc.rsplit('@', 1)[-1]}"} if proxy_url else None
    if proxy_url and proxy_url.username:
        settings.update(username=proxy_url.username, password=proxy_url.password or "")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("AMBARA_CHROMIUM_PATH"),
            proxy=settings,
        )
        page = browser.new_page()
        page.set_default_timeout(25000)
        restrictions = set()
        retry_after_seconds = []

        def record_restriction(response):
            if (urlsplit(response.url).hostname == urlsplit(PORTALS[prefix]).hostname
                    and response.status in (403, 429)):
                restrictions.add(response.status)
                retry_after = response.headers.get("retry-after", "")
                if retry_after.isdecimal():
                    retry_after_seconds.append(int(retry_after))
                elif retry_after:
                    from datetime import datetime, timezone
                    from email.utils import parsedate_to_datetime
                    try:
                        retry_after_seconds.append(max(0, int(
                            (parsedate_to_datetime(retry_after) - datetime.now(timezone.utc)).total_seconds()
                        )))
                    except (ValueError, TypeError, OverflowError):
                        pass

        page.on("response", record_restriction)
        try:
            page.goto(PORTALS[prefix], wait_until="domcontentloaded")
            report = parser(page, prefix, serial)
            if restrictions:
                print(json.dumps({
                    "status": "restricted",
                    "retry_after_seconds": max(retry_after_seconds, default=0),
                }))
            else:
                print(json.dumps({"status": "ok", "report": report}))
        except Exception as error:
            if os.environ.get("AMBARA_TRACKING_DEBUG") == "1":
                print(type(error).__name__, str(error), file=sys.stderr)
            print(json.dumps({
                "status": "restricted" if restrictions else "unavailable",
                "retry_after_seconds": max(retry_after_seconds, default=0),
            }))
        finally:
            browser.close()


if __name__ == "__main__":
    if len(sys.argv) != 2 or not re.fullmatch(r"\d{3}-\d{8}", sys.argv[1]):
        sys.exit("A canonical MAWB is required.")
    main(sys.argv[1])
