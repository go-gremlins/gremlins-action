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

import { createHash } from 'crypto'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import * as cache from '@actions/cache'
import * as core from '@actions/core'
import { instance, mock, reset, when } from 'ts-mockito'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TestMapCache } from '../src/cache'
import { Context } from '../src/context'
import { Version } from '../src/version'

vi.mock('@actions/core')
vi.mock('@actions/cache')

describe('TestMapCache', () => {
  const context = mock(Context)
  const version = mock(Version)
  let runnerTemp: string
  let workdir: string

  const inputs = (cacheOn: boolean): ReturnType<Context['getInputs']> => ({
    version: 'latest',
    args: undefined,
    workdir,
    token: '',
    cache: cacheOn,
  })

  const newCache = (): TestMapCache => new TestMapCache(instance(context), instance(version))

  const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex')

  beforeEach(() => {
    vi.clearAllMocks()
    runnerTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-'))
    workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-'))
    vi.stubEnv('RUNNER_TEMP', runnerTemp)
    vi.stubEnv('GITHUB_RUN_ID', '42')
    vi.stubEnv('GITHUB_RUN_ATTEMPT', '1')
    vi.stubEnv('GITHUB_JOB', 'mutation')
    vi.stubEnv('GREMLINS_CACHE_DIR', undefined)
    vi.stubEnv('GREMLINS_UNLEASH_TEST_MAP_DIR', undefined)
    when(context.getInputs()).thenReturn(inputs(true))
    when(context.platform()).thenReturn('linux')
    when(context.arch()).thenReturn('amd64')
    when(version.getRaw()).thenResolve('0.9.0')
    vi.mocked(cache.isFeatureAvailable).mockReturnValue(true)
  })

  afterEach(() => {
    reset(context)
    reset(version)
    vi.unstubAllEnvs()
  })

  const defaultDir = (): string => path.join(runnerTemp, 'gremlins-cache')

  it('does nothing when cache is off', async () => {
    when(context.getInputs()).thenReturn(inputs(false))
    const c = newCache()

    await c.restore()
    await c.save()

    expect(cache.restoreCache).not.toHaveBeenCalled()
    expect(cache.saveCache).not.toHaveBeenCalled()
    expect(process.env.GREMLINS_CACHE_DIR).toBeUndefined()
  })

  it('sets GREMLINS_CACHE_DIR under RUNNER_TEMP and restores by prefix', async () => {
    fs.writeFileSync(path.join(workdir, 'go.sum'), 'x')
    const prefix = `gremlins-testmap-linux-amd64-${sha256('x')}-`

    await newCache().restore()

    expect(cache.restoreCache).toHaveBeenCalledWith([defaultDir()], `${prefix}42-1-mutation`, [
      prefix,
    ])
    expect(process.env.GREMLINS_CACHE_DIR).toBe(defaultDir())
  })

  it('hashes a missing go.sum to a fixed value', async () => {
    await newCache().restore()

    expect(cache.restoreCache).toHaveBeenCalledWith(
      [defaultDir()],
      'gremlins-testmap-linux-amd64-nogosum-42-1-mutation',
      ['gremlins-testmap-linux-amd64-nogosum-']
    )
  })

  it('caches a workflow-set GREMLINS_CACHE_DIR', async () => {
    const own = path.join(runnerTemp, 'own')
    vi.stubEnv('GREMLINS_CACHE_DIR', own)

    await newCache().restore()

    expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([own])
    expect(process.env.GREMLINS_CACHE_DIR).toBe(own)
  })

  it('resolves a relative GREMLINS_CACHE_DIR against workdir', async () => {
    vi.stubEnv('GREMLINS_CACHE_DIR', 'gc')

    await newCache().restore()

    expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([path.join(workdir, 'gc')])
  })

  it('ignores GREMLINS_UNLEASH_TEST_MAP_DIR below Gremlins 0.10.0', async () => {
    vi.stubEnv('GREMLINS_UNLEASH_TEST_MAP_DIR', path.join(runnerTemp, 'own'))
    when(version.getRaw()).thenResolve('0.9.2')

    await newCache().restore()

    expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([defaultDir()])
    expect(process.env.GREMLINS_CACHE_DIR).toBe(defaultDir())
  })

  describe('from Gremlins 0.10.0', () => {
    beforeEach(() => {
      when(version.getRaw()).thenResolve('v0.10.0')
    })

    it('sets GREMLINS_UNLEASH_TEST_MAP_DIR only', async () => {
      await newCache().restore()

      expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([defaultDir()])
      expect(process.env.GREMLINS_UNLEASH_TEST_MAP_DIR).toBe(defaultDir())
      expect(process.env.GREMLINS_CACHE_DIR).toBeUndefined()
    })

    it('caches a workflow-set GREMLINS_UNLEASH_TEST_MAP_DIR, relative to workdir', async () => {
      vi.stubEnv('GREMLINS_UNLEASH_TEST_MAP_DIR', 'maps')

      await newCache().restore()

      const own = path.join(workdir, 'maps')
      expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([own])
      expect(process.env.GREMLINS_UNLEASH_TEST_MAP_DIR).toBe(own)
    })

    // Gremlins then warns the workflow's author to rename it.
    it('keeps a workflow-set GREMLINS_CACHE_DIR under its own name', async () => {
      const own = path.join(runnerTemp, 'own')
      vi.stubEnv('GREMLINS_CACHE_DIR', own)

      await newCache().restore()

      expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([own])
      expect(process.env.GREMLINS_CACHE_DIR).toBe(own)
      expect(process.env.GREMLINS_UNLEASH_TEST_MAP_DIR).toBeUndefined()
    })

    it('caches the new directory when the workflow sets both, as Gremlins does', async () => {
      const own = path.join(runnerTemp, 'new')
      vi.stubEnv('GREMLINS_CACHE_DIR', path.join(runnerTemp, 'old'))
      vi.stubEnv('GREMLINS_UNLEASH_TEST_MAP_DIR', own)

      await newCache().restore()

      expect(vi.mocked(cache.restoreCache).mock.calls[0][0]).toEqual([own])
    })
  })

  it('warns and skips below Gremlins 0.9.0', async () => {
    when(version.getRaw()).thenResolve('0.8.2')
    const c = newCache()

    await c.restore()
    await c.save()

    expect(core.warning).toHaveBeenCalled()
    expect(cache.restoreCache).not.toHaveBeenCalled()
    expect(cache.saveCache).not.toHaveBeenCalled()
    expect(process.env.GREMLINS_CACHE_DIR).toBeUndefined()
  })

  it('warns and skips when the cache service is unavailable', async () => {
    vi.mocked(cache.isFeatureAvailable).mockReturnValue(false)
    const c = newCache()

    await c.restore()
    await c.save()

    expect(core.warning).toHaveBeenCalled()
    expect(cache.restoreCache).not.toHaveBeenCalled()
    expect(cache.saveCache).not.toHaveBeenCalled()
    expect(process.env.GREMLINS_CACHE_DIR).toBeUndefined()
  })

  it('saves under the run key after restore', async () => {
    const c = newCache()
    await c.restore()
    fs.mkdirSync(defaultDir(), { recursive: true })
    fs.writeFileSync(path.join(defaultDir(), 'map'), 'm')

    await c.save()

    expect(cache.saveCache).toHaveBeenCalledWith(
      [defaultDir()],
      'gremlins-testmap-linux-amd64-nogosum-42-1-mutation'
    )
  })

  it('skips save when the directory is empty', async () => {
    const c = newCache()
    await c.restore()

    await c.save()

    expect(cache.saveCache).not.toHaveBeenCalled()
    expect(core.info).toHaveBeenCalled()
  })

  it('restore never throws', async () => {
    when(version.getRaw()).thenReject(new Error('lookup failed'))
    const c = newCache()

    await expect(c.restore()).resolves.toBeUndefined()
    await c.save()

    expect(core.warning).toHaveBeenCalled()
    expect(cache.saveCache).not.toHaveBeenCalled()
  })

  it('save never throws', async () => {
    vi.mocked(cache.saveCache).mockRejectedValue(new Error('upload failed'))
    const c = newCache()
    await c.restore()
    fs.mkdirSync(defaultDir(), { recursive: true })
    fs.writeFileSync(path.join(defaultDir(), 'map'), 'm')

    await expect(c.save()).resolves.toBeUndefined()
    expect(core.warning).toHaveBeenCalled()
  })
})
