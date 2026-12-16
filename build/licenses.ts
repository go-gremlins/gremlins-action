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

import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

import type { Plugin } from 'rolldown'

/** A bundled package's license notice. */
export interface Notice {
  name: string
  /** SPDX expression from the package's package.json. */
  license: string
  /** The package's license file, when it ships one. */
  text?: string
}

const NODE_MODULES = '/node_modules/'
// Blank lines only: Apache-2.0 centers its title with leading spaces.
const LEADING_BLANK_LINES = /^\s*\n/
const LICENSE_FILE = /^(licen[sc]e|copying)(\..*)?$/i

/**
 * Returns the npm package a bundled module belongs to, or undefined for
 * modules outside node_modules (project sources, bundler runtime).
 */
export function packageName(moduleId: string): string | undefined {
  return packageLocation(moduleId)?.name
}

function packageLocation(moduleId: string): { name: string; root: string } | undefined {
  // Rolldown and its plugins prefix virtual module ids with \0; they have no files to read.
  if (moduleId.startsWith('\0')) return undefined
  const path = moduleId.replaceAll('\\', '/')
  const start = path.lastIndexOf(NODE_MODULES)
  if (start === -1) return undefined
  const segments = path.slice(start + NODE_MODULES.length).split('/')
  const name = segments[0].startsWith('@') ? `${segments[0]}/${segments[1]}` : segments[0]
  return { name, root: path.slice(0, start + NODE_MODULES.length + name.length) }
}

/**
 * Renders notices as licenses.txt, in the layout ncc wrote it, sorted by
 * package name. A package bundled in several versions is listed once per
 * distinct notice.
 */
export function formatNotices(notices: Notice[]): string {
  // Default sort is code-unit order, so the file doesn't depend on the build machine's locale;
  // each entry starts with its name and a newline, so it also sorts by name.
  const entries = [...new Set(notices.map(renderNotice))].sort()
  return `${entries.join('\n\n')}\n`
}

function renderNotice({ name, license, text }: Notice): string {
  return [name, license, text?.replace(LEADING_BLANK_LINES, '').trimEnd()]
    .filter(Boolean)
    .join('\n')
}

/**
 * Rolldown plugin that writes the license notices of every package in the
 * bundle to `fileName`, next to the bundle.
 */
export function licenses(fileName = 'licenses.txt'): Plugin {
  return {
    name: 'licenses',
    generateBundle(_, bundle) {
      // Keyed by folder, not name: each bundled version of a package has its own notice.
      const packages = new Map<string, string>()
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        for (const id of output.moduleIds) {
          const location = packageLocation(id)
          if (location) packages.set(location.root, location.name)
        }
      }
      const notices = [...packages].map(([root, name]) => readNotice(name, root))
      this.emitFile({ type: 'asset', fileName, source: formatNotices(notices) })
    },
  }
}

function readNotice(name: string, root: string): Notice {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  // Old packages declare `license` as an object.
  const license: string = manifest.license?.type ?? manifest.license ?? ''
  const file = readdirSync(root).find((entry) => LICENSE_FILE.test(entry))
  return { name, license, text: file && readFileSync(join(root, file), 'utf8') }
}
