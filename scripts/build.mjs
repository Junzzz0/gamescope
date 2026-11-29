import { rmSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Vinext currently preserves unreferenced static chunks between builds. Start
// from an empty project-local dist directory so removed features cannot remain
// in the offline deliverable.
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(projectRoot, 'dist');
if (!output.startsWith(projectRoot + sep))
  throw new Error('Refusing to clean a build path outside the project');
rmSync(output, { recursive: true, force: true });

// vinext beta.5 calls process.exit immediately after closing its prerender server.
// On Windows, allow libuv/native build workers to finish closing first. Failures
// still exit immediately with their original nonzero status; no errors are masked.
const originalExit = process.exit.bind(process);
if (process.platform === 'win32') {
  process.exit = (code = 0) => {
    if (Number(code) !== 0) return originalExit(code);
    process.exitCode = 0;
    setTimeout(() => originalExit(process.exitCode ?? 0), 1000);
  };
}
process.argv = [process.execPath, 'vinext', 'build', ...process.argv.slice(2)];
await import('../node_modules/vinext/dist/cli.js');
