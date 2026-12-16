import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'

// Only the files shipped in dist are eligible. No runtime caching of user data.
const names = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile() && e.name !== 'sw.js')
  .map((e) => e.parentPath.replaceAll('\\', '/').slice(4) + '/' + e.name)
  .sort()
const digest = createHash('sha256')
for (const name of names) digest.update(name).update(await readFile('dist' + name))
const worker = await readFile('scripts/worker.js', 'utf8')
const id = digest.update(worker).digest('hex').slice(0, 20)
await writeFile(
  'dist/sw.js',
  "const version='dodaios-pdf-" + id + "';\nconst assets=" + JSON.stringify(names) + ';\n' + worker,
)
