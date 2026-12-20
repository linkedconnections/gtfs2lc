const { execFile } = require("node:child_process");
const { cp, mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const run = promisify(execFile);
const cli = path.resolve(__dirname, "../bin/gtfs2lc.js");
let root, feed, agency;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "timezone "));
  feed = path.join(root, "test feed");
  await cp(path.join(__dirname, "arrow-feed"), feed, { recursive: true });
  agency = path.join(feed, "agency.txt");
});
afterEach(async () => rm(root, { recursive: true, force: true }));

async function convert() {
  const { stdout } = await run(
    process.execPath,
    [
      cli,
      "--agency-timezone",
      "--workers",
      "2",
      "--fresh",
      "--stream",
      "--output",
      path.join(root, "result"),
      feed,
    ],
    { env: { ...process.env, TZ: "Pacific/Honolulu" } },
  );
  return stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

test("use one agency zone across worker threads and the DST change", async () => {
  await writeFile(
    agency,
    (await readFile(agency, "utf8")).trimEnd() +
      '\nOTHER,"Other, Inc.",https://example.org,Europe/Brussels\n',
  );
  const rows = await convert();
  expect(
    rows
      .filter((row) => row.trip.trip_id === "t/shuttle")
      .map((row) => row.departureTime)
      .sort(),
  ).toEqual(["2026-10-24T06:15:00.000Z", "2026-10-25T07:15:00.000Z"]);
});

test("reject a missing agency.txt before preparing the feed", async () => {
  await rm(agency);
  await expect(convert()).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringMatching(/agency_timezone/),
  });
});

test.each(["", "Europe/London", "Mars/Crater", "+01:00"])(
  "reject missing, conflicting or unsupported agency time zones: %p",
  async (zone) => {
    const file = path.join(feed, "trips.txt");
    const before = await readFile(file);
    const header = "agency_id,agency_name,agency_url,agency_timezone\n";
    const first = "DEMO,A,https://example.org,";
    await writeFile(
      agency,
      header +
        first +
        zone +
        (zone === "Europe/London"
          ? "\nOTHER,B,https://example.org,Europe/Brussels"
          : ""),
    );
    await expect(convert()).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringMatching(/agency_timezone/),
    });
    expect(await readFile(file)).toEqual(before);
  },
);
