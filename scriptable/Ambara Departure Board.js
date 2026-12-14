// Variables used by Scriptable.
// icon-color: orange; icon-glyph: plane-departure;

const keys = {
  origin: "ambara.departureBoard.origin",
  token: "ambara.departureBoard.token",
  previewAccessKey: "ambara.departureBoard.previewAccessKey",
  cache: "ambara.departureBoard.cache",
};
const colors = {
  background: "#11100D", amber: "#FFBF58", light: "#FFE2AD",
  muted: "#B5A58A", divider: "#3A3020", warning: "#FF9C78",
};

function stored(key) {
  return Keychain.contains(key) ? Keychain.get(key) : "";
}

async function settings() {
  const menu = new Alert();
  menu.title = "Ambara Departures";
  menu.addAction("Preview small");
  menu.addAction("Preview medium");
  menu.addAction("Preview large");
  menu.addAction("Configure live feed");
  menu.addAction("Preview sample data");
  menu.addCancelAction("Close");
  const choice = await menu.presentSheet();
  if (choice !== 3) return choice;

  const form = new Alert();
  form.title = "Configure live feed";
  form.message = "Enter the HTTPS origin of Ambara and the widget token.";
  form.addTextField("https://your-ambara-domain", stored(keys.origin));
  form.addSecureTextField("Widget token", "");
  form.addSecureTextField("Vercel preview key (optional)", "");
  form.addAction("Save");
  form.addCancelAction("Cancel");
  if (await form.presentAlert() < 0) return -1;
  const origin = form.textFieldValue(0).trim().replace(/\/$/, "");
  const sameOrigin = origin === stored(keys.origin);
  const token = form.textFieldValue(1).trim() || (sameOrigin ? stored(keys.token) : "");
  const previewAccessKey = form.textFieldValue(2).trim() || (sameOrigin ? stored(keys.previewAccessKey) : "");
  if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) || token.length < 32) {
    const error = new Alert();
    error.title = "Check the feed settings";
    error.message = "Use an HTTPS origin and a widget token of at least 32 characters.";
    error.addAction("OK");
    await error.presentAlert();
    return -1;
  }
  if (stored(keys.cache)) Keychain.remove(keys.cache);
  Keychain.set(keys.origin, origin);
  Keychain.set(keys.token, token);
  if (previewAccessKey) Keychain.set(keys.previewAccessKey, previewAccessKey);
  else if (stored(keys.previewAccessKey)) Keychain.remove(keys.previewAccessKey);
  return 1;
}

async function loadBoard() {
  const origin = stored(keys.origin);
  const token = stored(keys.token);
  if (!origin || !token) return { flights: [], message: "Open Scriptable to set up the feed" };
  try {
    const request = new Request(origin + "/api/internal/departure-board");
    request.timeoutInterval = 10;
    const previewAccessKey = stored(keys.previewAccessKey);
    request.headers = {
      Authorization: "Bearer " + token,
      ...(previewAccessKey ? { "x-vercel-protection-bypass": previewAccessKey } : {}),
    };
    request.onRedirect = () => null;
    const board = await request.loadJSON();
    if (request.response.statusCode === 401 || request.response.statusCode === 403) {
      if (stored(keys.cache)) Keychain.remove(keys.cache);
      return { flights: [], message: "Check the widget token in Scriptable" };
    }
    if (request.response.statusCode !== 200 || !Array.isArray(board.flights)) throw new Error("Invalid feed");
    Keychain.set(keys.cache, JSON.stringify({ board, fetchedAt: Date.now() }));
    return board;
  } catch {
    try {
      const cached = JSON.parse(stored(keys.cache));
      if (Array.isArray(cached.board.flights) && Date.now() - cached.fetchedAt < 24 * 60 * 60_000) {
        return { ...cached.board, cached: true };
      }
    } catch {
      // A first run has no cached feed.
    }
    return { flights: [], message: "Live feed unavailable" };
  }
}

function label(parent, value, size, color, bold = false) {
  const view = parent.addText(value);
  view.font = bold ? Font.boldMonospacedSystemFont(size) : Font.regularMonospacedSystemFont(size);
  view.textColor = new Color(color);
  view.lineLimit = 1;
  view.minimumScaleFactor = 0.65;
  return view;
}

function dateLabel(date) {
  if (!date) return "Date TBD";
  const month = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][Number(date.slice(5, 7)) - 1];
  return month ? date.slice(8, 10) + " " + month : date;
}

function countdown(flight, now) {
  if (flight.status === "Cargo departed") return "DEP OK";
  const when = Date.parse(flight.scheduledAt);
  if (!Number.isFinite(when)) return "TBD";
  const minutes = Math.ceil((when - now) / 60_000);
  if (minutes <= 0) return "DEP pending";
  if (minutes < 60) return "T−" + minutes + "m";
  return "T−" + Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}

function statusText(flight) {
  return flight.status === "Cargo departed" ? "Cargo departed" : "Awaiting cargo DEP";
}

function divider(widget) {
  const line = widget.addStack();
  line.size = new Size(0, 1);
  line.backgroundColor = new Color(colors.divider);
}

function syncLabel(value) {
  if (!value) return "No carrier sync";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "No carrier sync";
  const format = new DateFormatter();
  format.dateFormat = "dd MMM HH:mm";
  return "Synced " + format.string(date);
}

function render(board, family, now = Date.now()) {
  const widget = new ListWidget();
  widget.backgroundColor = new Color(colors.background);
  widget.setPadding(12, 12, 11, 12);
  widget.refreshAfterDate = new Date(now + 15 * 60_000);
  const small = family === "small";
  const limit = small ? 1 : family === "large" ? 5 : 2;
  label(widget, board.sample ? "AMBARA · SAMPLE" : "AMBARA / DEPARTURES", small ? 10 : 12, colors.amber, true);
  widget.addSpacer(small ? 7 : 5);
  divider(widget);
  if (board.flights.length === 0) {
    widget.addSpacer();
    const message = label(widget, board.message ?? "No active departures", 12, colors.light);
    message.lineLimit = 3;
  }
  for (const flight of board.flights.slice(0, limit)) {
    widget.addSpacer(small ? 7 : 4);
    const route = flight.origin + " → " + flight.destination;
    const weight = Number.isFinite(flight.chargeableWeightKg) ? flight.chargeableWeightKg + " kg CW" : "CW TBD";
    const time = dateLabel(flight.date) + (flight.actualTime ? " " + flight.actualTime + " DEP" :
      flight.scheduledTime ? " " + flight.scheduledTime + " SCH" : " · Time TBD");
    const row = widget.addStack();
    row.centerAlignContent();
    label(row, flight.flight, small ? 24 : 17, colors.amber, true);
    row.addSpacer(7);
    label(row, small ? route : route + "  " + time, small ? 11 : 11, colors.light, true);
    if (small) {
      widget.addSpacer(3);
      label(widget, time, 11, colors.light);
    }
    const detail = widget.addStack();
    label(detail, weight + " · " + countdown(flight, now), 10, colors.muted);
    if (!small) {
      detail.addSpacer();
      label(detail, statusText(flight), 10, colors.light);
    } else {
      label(widget, statusText(flight), 10, colors.light);
    }
    if (flight.exceptions.length) label(widget, flight.exceptions.join(" · "), 9, colors.warning);
    if (!small) {
      widget.addSpacer(3);
      divider(widget);
    }
  }
  widget.addSpacer();
  label(widget, (board.cached ? "Offline · " : "") + syncLabel(board.lastSuccessfulSync), 9,
    board.cached ? colors.warning : colors.muted);
  return widget;
}

function sampleBoard() {
  const now = Date.now();
  const flights = Array.from({ length: 5 }, (_, index) => {
    const target = new Date(now + (index + 1) * 58 * 60_000);
    const local = new Date(target.getTime() + 7 * 60 * 60_000).toISOString();
    return {
      flight: "ZZ" + (101 + index), date: local.slice(0, 10), origin: "CGK",
      destination: ["CMB", "DOH", "KUL", "DEL", "DPS"][index],
      chargeableWeightKg: 140 + index * 26,
      scheduledTime: local.slice(11, 16), scheduledAt: target.toISOString(),
      actualTime: null, status: "Awaiting DEP", exceptions: index === 1 ? ["Possible split"] : [],
    };
  });
  return { flights, sample: true, lastSuccessfulSync: new Date(now).toISOString() };
}

async function main() {
  if (config.runsInWidget) {
    Script.setWidget(render(await loadBoard(), config.widgetFamily));
  } else {
    const choice = await settings();
    if (choice < 0) return;
    let family = ["small", "medium", "large"][choice] ?? "medium";
    if (choice === 4) {
      const size = new Alert();
      size.title = "Sample departure board";
      size.addAction("Small");
      size.addAction("Medium");
      size.addAction("Large");
      size.addCancelAction("Cancel");
      family = ["small", "medium", "large"][await size.presentSheet()];
      if (!family) return;
    }
    const widget = render(choice === 4 ? sampleBoard() : await loadBoard(), family);
    if (family === "small") await widget.presentSmall();
    else if (family === "large") await widget.presentLarge();
    else await widget.presentMedium();
  }
  Script.complete();
}

await main();
