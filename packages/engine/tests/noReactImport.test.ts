import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let out = ''

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'engine-dist-'))
  execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.json', '--outDir', out], {
    cwd: root,
  })
}, 60_000)
afterAll(() => rmSync(out, { recursive: true, force: true }))

const specifiers = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)].map(
    (match) => match[1],
  )

function reachable(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>()
  const packages = new Set<string>()
  const visit = (file: string) => {
    if (files.has(file)) return
    files.add(file)
    for (const specifier of specifiers(file)) {
      if (specifier.startsWith('.')) visit(resolve(dirname(file), specifier))
      else packages.add(specifier)
    }
  }
  visit(join(out, entry))
  return { files: [...files], packages: [...packages] }
}

it.each(['index.js', 'payload.js'])('dist/%s never imports react', (entry) => {
  const { files, packages } = reachable(entry)
  expect(files.length).toBeGreaterThan(0)
  expect(files.some((file) => file.endsWith('react.js'))).toBe(false)
  expect(packages.filter((name) => name === 'react' || name.startsWith('react/'))).toEqual([])
  expect(packages.filter((name) => !name.startsWith('node:'))).toEqual([])
})

it('dist/react.js imports react and the engine root only', () => {
  const { packages } = reachable('react.js')
  expect(packages).toEqual(['react'])
})
