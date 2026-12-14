export function flightKey(value: string) {
  const match = /^([A-Z][A-Z0-9]|[0-9][A-Z])[- ]*0*(\d{1,4}[A-Z]?)$/.exec(value.trim().toUpperCase());
  return match ? match[1] + match[2] : null;
}

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
function dateKey(text: string) {
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return text;
  const [day, month, year] = text.replaceAll("-", " ").split(" ");
  return [year, String(months.indexOf(month) + 1).padStart(2, "0"), day.padStart(2, "0")].join("-");
}

export function extractDepartures(prefix: string, report: string) {
  const patterns: Record<string, RegExp> = {
    "157": new RegExp(String.raw`Departed from (?<airport>[A-Z]{3}) on (?<flight>[A-Z0-9]{2} *\d+[A-Z]?)\/(?<date>\d{1,2}-[A-Za-z]{3}-\d{4})\s+(?<pieces>\d+) Pcs[^\n]*\n[^\n]+\n(?<time>\d\d:\d\d)`, "g"),
    "603": new RegExp(String.raw`DEPARTURE\s+Departed (?<pieces>\d+) pcs [^\n]+ on (?<flight>[A-Z0-9]{2}-\d+[A-Z]?)\s*,\s*(?<date>\d{1,2} [A-Za-z]{3} \d{4}) (?<flightTime>\d\d:\d\d) \((?<timeType>[AS])\) at (?<airport>[A-Z]{3})\s+[A-Z]{3}\s+•\s+\d{1,2} [A-Za-z]{3} \d{4}, (?<time>\d\d:\d\d:\d\d)`, "g"),
    "232": new RegExp(String.raw`(?<time>\d\d:\d\d)\s+(?<airport>[A-Z]{3})\s+\w{3}, \d{1,2} [A-Za-z]{3} \d{4}\s+Departed from [^\n]+\s+Handling Package\s*:\s*(?<pieces>\d+) Piece\(s\)[^\n]*\n(?<flight>[A-Z0-9]{2}\d+[A-Z]?), (?<date>\d{4}-\d\d-\d\d)\s+Flight Departed\s+STD: (?<hour>\d\d)(?<minute>\d\d)`, "g"),
  };
  return [...report.matchAll(patterns[prefix])].map(({ groups }) => {
    const { airport, flight, date, pieces, time, flightTime, timeType, hour, minute } = groups!;
    return {
      airport, flight: flightKey(flight), date: dateKey(date), pieces: Number(pieces),
      eventTime: time,
      scheduledTime: hour ? hour + ":" + minute : timeType === "S" ? flightTime : null,
      reportedActualTime: timeType === "A" ? flightTime : prefix === "157" ? time : null,
    };
  });
}

export function reconcile(
  events: ReturnType<typeof extractDepartures>,
  booking: { flight: string | null; date: string | null; airport: string | null; pieces: number | null },
) {
  const sameOrigin = events.filter((event) => event.airport === booking.airport && event.date === booking.date);
  const matches = sameOrigin.filter((event) => event.flight === booking.flight && booking.flight);
  // Each repeated milestone may cover the same cargo. Never sum them.
  const departedPieces = Math.max(0, ...matches.map((event) => event.pieces));
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const lateReports = matches.flatMap((event) => {
    if (!event.scheduledTime) return [];
    const difference = minutes(event.reportedActualTime ?? event.eventTime) - minutes(event.scheduledTime);
    return difference > 0 ? [difference] : [];
  });
  return {
    // A late report can reflect posting latency. It is not an aircraft delay measurement.
    possibleDelayMinutes: lateReports.length ? Math.min(...lateReports) : null,
    departureConfirmed: Boolean(booking.pieces && departedPieces >= booking.pieces),
    possibleSplit: Boolean(booking.pieces && departedPieces > 0 && departedPieces < booking.pieces),
    possibleFlightChange: Boolean(booking.flight && sameOrigin.some((event) => event.flight !== booking.flight)),
    matches,
  };
}

export function extractSchedules(prefix: string, report: string) {
  const schedules: { flight: string | null; date: string; airport: string; time: string }[] = [];
  if (prefix === "157") {
    const route = /(?:^|\n)((?:[A-Z]{3}\n){2,})(?=\d{2}-[A-Za-z]{3}-\d{2})/.exec(report);
    const airports = route?.[1].trim().split("\n") ?? [];
    const legs = [...report.matchAll(/^(\d{2})-([A-Za-z]{3})-(\d{2}) (\d\d:\d\d)\n[^\n]+\n\d+\nPcs\n([A-Z0-9]{2}-\d+\w?)\(/gm)];
    if (airports.length === legs.length + 1) {
      for (const [index, [, day, month, year, time, flight]] of legs.entries()) {
        schedules.push({ flight: flightKey(flight), date: dateKey(day + "-" + month + "-20" + year), airport: airports[index], time });
      }
    }
  }
  if (prefix === "603") {
    for (const [, flight, date, time, airport] of report.matchAll(/([A-Z0-9]{2}-\d+[A-Z]?)\nDeparture:(\d{1,2} [A-Za-z]{3} \d{4}) (\d\d:\d\d)\(S\)\n([A-Z]{3})\s+–/g)) {
      schedules.push({ flight: flightKey(flight), date: dateKey(date), airport, time });
    }
  }
  if (prefix === "232") {
    for (const [, airport, flight, date, hour, minute] of report.matchAll(/\d\d:\d\d\s+([A-Z]{3})\s+\w{3},[^\n]+\nGoods Manifested[^\n]+\nHandling Package[^\n]+\n([A-Z0-9]{2}\d+[A-Z]?), (\d{4}-\d\d-\d\d)\nGood Manifested\nSTD: (\d\d)(\d\d)/g)) {
      schedules.push({ flight: flightKey(flight), date, airport, time: hour + ":" + minute });
    }
  }
  return schedules;
}
