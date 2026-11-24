#!/usr/bin/env node
import { createCli } from '../dist/index.js';

const cli = createCli();
try {
  await cli.parseAsync(process.argv);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
