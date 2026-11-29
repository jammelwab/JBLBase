// The weekly run (Friday evening, .github/workflows/weekly.yml): simulations
// with real engines. Needs STOCKFISH_PATH; PATRICIA_PATH and MOTIF_DIR are
// optional. Locally: STOCKFISH_PATH=/path/to/stockfish pnpm test:weekly
import { defineConfig } from "vitest/config";
import base from "./vite.config";

// Not mergeConfig: it would add the exclude list of the normal tests, which
// leaves out tests/weekly.
export default defineConfig({
    ...base,
    test: {
        environment: "node",
        include: ["tests/weekly/**/*.test.ts"],
        testTimeout: 3_600_000,
        fileParallelism: false,
    },
});
