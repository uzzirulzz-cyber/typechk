import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll } from 'vitest';

const dataDirectory = mkdtempSync(path.join(tmpdir(), 'playbeat-tests-'));
process.env.PLAYBEAT_DATA_DIR = dataDirectory;

afterAll(() => {
  rmSync(dataDirectory, { recursive: true, force: true });
});
