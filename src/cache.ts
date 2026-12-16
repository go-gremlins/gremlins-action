/*
 * Copyright 2022 The Gremlins Authors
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

import { createHash } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { readdir } from 'fs/promises'
import * as os from 'os'
import * as path from 'path'

import * as cache from '@actions/cache'
import * as core from '@actions/core'
import * as semver from 'semver'

import { Context } from './context'
import { Version } from './version'

const CACHE_DIR_SINCE = '0.9.0'
const KEY_PREFIX = 'gremlins-testmap'
const NO_GO_SUM = 'nogosum'

interface Target {
  dir: string
  key: string
}

/**
 * Keeps Gremlins' test map between workflow runs, when the `cache` input is
 * on. Call restore() before running Gremlins and save() after it, whatever
 * its outcome. Neither method throws: cache problems are logged as warnings.
 */
export class TestMapCache {
  // Set only by a restore() that passed every check, so save() follows it.
  private target: Target | undefined

  constructor(
    private ctx: Context,
    private version: Version
  ) {}

  /**
   * Points GREMLINS_CACHE_DIR at the cached directory and restores the most
   * recent map saved for this OS, arch and go.sum.
   */
  async restore(): Promise<void> {
    try {
      const { cache: enabled, workdir } = this.ctx.getInputs()
      if (!enabled || !(await this.canCache())) return

      const prefix = this.keyPrefix(workdir)
      const dir = cacheDir(workdir)
      // Gremlins reads it from the environment it inherits from this step.
      process.env.GREMLINS_CACHE_DIR = dir
      this.target = { dir, key: `${prefix}${runSuffix()}` }
      await cache.restoreCache([dir], this.target.key, [prefix])
    } catch (error) {
      core.warning(`Test map cache not restored: ${message(error)}`)
    }
  }

  /** Saves the test map under a key unique to this run attempt. */
  async save(): Promise<void> {
    if (!this.target) return
    try {
      if (await isEmpty(this.target.dir)) {
        core.info('No test map to cache: is --test-selection on?')
        return
      }
      await cache.saveCache([this.target.dir], this.target.key)
    } catch (error) {
      core.warning(`Test map cache not saved: ${message(error)}`)
    }
  }

  private async canCache(): Promise<boolean> {
    const release = await this.version.getRaw()
    if (semver.lt(release, CACHE_DIR_SINCE)) {
      core.warning(
        `Gremlins ${release} cannot use the test map cache: it needs ${CACHE_DIR_SINCE} or newer`
      )
      return false
    }
    if (!cache.isFeatureAvailable()) {
      core.warning('The cache service is not available: test map not cached')
      return false
    }
    return true
  }

  private keyPrefix(workdir: string | undefined): string {
    return `${KEY_PREFIX}-${this.ctx.platform()}-${this.ctx.arch()}-${goSumHash(workdir)}-`
  }
}

// Gremlins runs in workdir, so a relative GREMLINS_CACHE_DIR is relative to it.
function cacheDir(workdir: string | undefined): string {
  const own = process.env.GREMLINS_CACHE_DIR
  if (own) return path.resolve(workdir || '.', own)
  return path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'gremlins-cache')
}

function goSumHash(workdir: string | undefined): string {
  const goSum = path.join(workdir || '.', 'go.sum')
  if (!existsSync(goSum)) return NO_GO_SUM
  return createHash('sha256').update(readFileSync(goSum)).digest('hex')
}

// The job keeps two jobs of one run from saving under the same key.
function runSuffix(): string {
  const { GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_JOB } = process.env
  return `${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_JOB}`
}

async function isEmpty(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length === 0
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true
    throw error
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
