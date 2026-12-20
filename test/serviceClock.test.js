const { execFileSync } = require("node:child_process");
const path = require("node:path");

// Exercise the stream in a process with an explicit TZ, independent of Jest's
// host timezone. Changing process.env.TZ inside Jest won't reliably change Date.
function times(zone, date, start, departure, arrival) {
  const builder = path.join(__dirname, "../lib/ConnectionsBuilder.js");
  const script = `
    const Builder = require(process.argv[1]);
    const stream = new Builder();
    stream.on("data", c => console.log(JSON.stringify([
      c.trip.startTime, c.departureTime, c.arrivalTime,
    ])));
    stream.end({value: {
      serviceDates: [process.argv[2]],
      trip: {startTime_dfm: process.argv[3]},
      departure_dfm: process.argv[4],
      arrival_dfm: process.argv[5],
    }});
  `;
  return JSON.parse(
    execFileSync(
      process.execPath,
      ["-e", script, builder, date, start, departure, arrival],
      { env: { ...process.env, TZ: zone }, encoding: "utf8" },
    ),
  );
}

test("spring Sunday uses local noon minus 12 elapsed hours", () => {
  expect(
    times("Europe/Helsinki", "20260329", "03:55:00", "05:04:00", "05:09:00"),
  ).toEqual([
    "2026-03-29T00:55:00.000Z",
    "2026-03-29T02:04:00.000Z",
    "2026-03-29T02:09:00.000Z",
  ]);
});

test("autumn Sunday uses the second 03:33", () => {
  expect(
    times("Europe/Helsinki", "20261025", "03:33:00", "03:37:00", "03:42:00"),
  ).toEqual([
    "2026-10-25T01:33:00.000Z",
    "2026-10-25T01:37:00.000Z",
    "2026-10-25T01:42:00.000Z",
  ]);
});

test("extended Saturday hours still use Saturday's noon", () => {
  expect(
    times("Europe/Helsinki", "20261024", "27:33:00", "27:59:00", "28:06:00"),
  ).toEqual([
    "2026-10-25T00:33:00.000Z",
    "2026-10-25T00:59:00.000Z",
    "2026-10-25T01:06:00.000Z",
  ]);
});

test("a half-hour shift works with seconds and abbreviated times", () => {
  expect(
    times("Australia/Lord_Howe", "20260405", "01:30", "02:05:06", "02:23:45"),
  ).toEqual([
    "2026-04-04T15:00:00.000Z",
    "2026-04-04T15:35:06.000Z",
    "2026-04-04T15:53:45.000Z",
  ]);
});
