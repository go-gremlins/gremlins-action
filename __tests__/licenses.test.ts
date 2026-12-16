/*
 * Copyright 2026 The Gremlins Authors
 *
 *    Licensed under the Apache License, Version 2.0 (the "License");
 *    you may not use this file except in compliance with the License.
 *    You may obtain a copy of the License at
 *
 *        http://www.apache.org/licenses/LICENSE-2.0
 *
 *    Unless required by applicable law or agreed to in writing, software
 *    distributed under the License is distributed on an "AS IS" BASIS,
 *    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *    See the License for the specific language governing permissions and
 *    limitations under the License.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'

import type { OutputBundle } from 'rolldown'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatNotices, licenses, packageName } from '../build/licenses'

describe('packageName', () => {
  it('finds an unscoped package', () => {
    expect(packageName('/r/node_modules/semver/index.js')).toBe('semver')
  })

  it('finds a scoped package', () => {
    expect(packageName('/r/node_modules/@actions/core/lib/core.js')).toBe('@actions/core')
  })

  it('uses the innermost node_modules', () => {
    expect(packageName('/r/node_modules/a/node_modules/b/x.js')).toBe('b')
  })

  it('handles Windows separators', () => {
    expect(packageName('C:\\r\\node_modules\\@actions\\core\\lib\\core.js')).toBe('@actions/core')
  })

  it('ignores sources outside node_modules', () => {
    expect(packageName('/r/src/main.ts')).toBeUndefined()
  })

  it('ignores virtual modules', () => {
    expect(packageName('\0rolldown/runtime.js')).toBeUndefined()
  })

  it('ignores virtual modules that wrap a package', () => {
    expect(packageName('\0/r/node_modules/semver/index.js?commonjs-proxy')).toBeUndefined()
  })
})

describe('formatNotices', () => {
  it('sorts by name and separates entries with a blank line', () => {
    expect(
      formatNotices([
        { name: 'b', license: 'ISC', text: 'B text\n' },
        { name: '@a/x', license: 'MIT', text: 'A text' },
      ])
    ).toBe('@a/x\nMIT\nA text\n\nb\nISC\nB text\n')
  })

  it('keeps the indentation of the license text', () => {
    const text = '\n                                 Apache License\n\n'
    expect(formatNotices([{ name: 'd', license: 'Apache-2.0', text }])).toBe(
      'd\nApache-2.0\n                                 Apache License\n'
    )
  })

  it('lists a package without license text by name and id', () => {
    expect(formatNotices([{ name: 'c', license: 'MIT' }])).toBe('c\nMIT\n')
  })

  it('lists a package once', () => {
    const notice = { name: 'c', license: 'MIT', text: 'T' }
    expect(formatNotices([notice, notice])).toBe('c\nMIT\nT\n')
  })

  it('lists each distinct license text of a package with several versions', () => {
    expect(
      formatNotices([
        { name: 'c', license: 'MIT', text: 'B' },
        { name: 'c', license: 'MIT', text: 'A' },
      ])
    ).toBe('c\nMIT\nA\n\nc\nMIT\nB\n')
  })
})

describe('licenses', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'licenses-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  function write(path: string, content: string): void {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }

  function generate(moduleIds: string[]): unknown {
    const emitted: unknown[] = []
    const context = { emitFile: (file: unknown) => emitted.push(file) }
    const bundle = { 'index.js': { type: 'chunk', moduleIds } } as unknown as OutputBundle
    const hook = licenses().generateBundle as (...args: unknown[]) => void
    hook.call(context, {}, bundle, true)
    return emitted[0]
  }

  it('emits the notices of every bundled package', () => {
    write('node_modules/legacy/package.json', '{"license":{"type":"BSD-2-Clause"}}')
    write('node_modules/legacy/LICENSE.md', 'Legacy text')
    write('node_modules/bare/package.json', '{"license":"ISC"}')
    write('node_modules/dup/package.json', '{"license":"MIT"}')
    write('node_modules/dup/license', 'Old text')
    write('node_modules/a/node_modules/dup/package.json', '{"license":"MIT"}')
    write('node_modules/a/node_modules/dup/COPYING', 'New text')

    const emitted = generate([
      join(root, 'src/main.ts'),
      '\0rolldown/runtime.js',
      join(root, 'node_modules/legacy/index.js'),
      join(root, 'node_modules/bare/lib/index.js'),
      join(root, 'node_modules/dup/index.js'),
      join(root, 'node_modules/a/node_modules/dup/index.js'),
    ])

    expect(emitted).toEqual({
      type: 'asset',
      fileName: 'licenses.txt',
      source:
        'bare\nISC\n\ndup\nMIT\nNew text\n\ndup\nMIT\nOld text\n\nlegacy\nBSD-2-Clause\nLegacy text\n',
    })
  })
})
