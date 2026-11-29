// node:test reporter: writes the results to E2E_RESULT (JSON) for the Friday
// report (scripts/weekly-report.mjs). Prints nothing; the spec reporter does.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export default async function* reporter(source) {
  const passed = [];
  const failed = [];
  for await (const event of source) {
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    if (event.data.details?.type === "suite") continue;
    (event.type === "test:pass" ? passed : failed).push(event.data.name);
  }
  const file = process.env.E2E_RESULT;
  if (file) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify(
        { total: passed.length + failed.length, passed: passed.length, failed },
        null,
        1,
      ),
    );
  }
  yield "";
}
