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
import * as core from '@actions/core'
import { exec } from '@actions/exec'
import { instance, mock, reset, when } from 'ts-mockito'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Artifact } from '../src/artifact'
import { Context } from '../src/context'
import { Gremlins } from '../src/gremlins'
import { Version } from '../src/version'

vi.mock('@actions/core')
vi.mock('@actions/exec')

describe('gremlins', () => {
  const context = mock(Context)
  const artifact = mock(Artifact)
  const version = mock(Version)

  afterEach(() => {
    reset(context)
    reset(artifact)
    reset(version)
    vi.unstubAllEnvs()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    when(artifact.getExePath()).thenResolve('path/to/go')
    when(version.getRaw()).thenResolve('0.8.0')
    vi.stubEnv('GITHUB_OUTPUT', '')
    vi.mocked(exec).mockResolvedValue(0)
  })

  const newGremlins = (): Gremlins =>
    new Gremlins(instance(context), instance(artifact), instance(version))

  it('runs gremlins unleash', async () => {
    const gremlins = newGremlins()

    await gremlins.run()

    expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {
      ignoreReturnCode: true,
    })
  })

  it('runs gremlins unleash with args', async () => {
    when(context.getInputs()).thenReturn({
      workdir: undefined,
      args: '--tags="tag1,tag2" --silent',
      version: '1.2.3',
      token: '',
      cache: false,
    })

    const gremlins = newGremlins()

    await gremlins.run()

    // exec parses the command line, so quoted args keep their spaces.
    expect(exec).toHaveBeenCalledWith(
      '"path/to/go" unleash --tags="tag1,tag2" --silent',
      [],
      { ignoreReturnCode: true }
    )
  })

  it('runs gremlins unleash in workdir', async () => {
    when(context.getInputs()).thenReturn({
      workdir: 'test/dir',
      args: undefined,
      version: '1.2.3',
      token: '',
      cache: false,
    })

    const gremlins = newGremlins()

    await gremlins.run()

    expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {
      ignoreReturnCode: true,
      cwd: 'test/dir',
    })
  })

  it('passes --ci-output before the args when supported', async () => {
    vi.stubEnv('GITHUB_OUTPUT', '/runner/out')
    when(context.getInputs()).thenReturn({
      workdir: undefined,
      args: '--silent',
      version: '0.8.0',
      token: '',
      cache: false,
    })

    await newGremlins().run()

    // Before the args, so a --ci-output the user passes wins.
    expect(exec).toHaveBeenCalledWith(
      '"path/to/go" unleash --ci-output "/runner/out" --silent',
      [],
      { ignoreReturnCode: true }
    )
  })

  it('quotes a GITHUB_OUTPUT path with spaces', async () => {
    vi.stubEnv('GITHUB_OUTPUT', '/my runner/out')

    await newGremlins().run()

    expect(exec).toHaveBeenCalledWith(
      '"path/to/go" unleash --ci-output "/my runner/out"',
      [],
      { ignoreReturnCode: true }
    )
  })

  it('skips --ci-output before Gremlins 0.8.0', async () => {
    vi.stubEnv('GITHUB_OUTPUT', '/runner/out')
    when(version.getRaw()).thenResolve('0.7.0')

    await newGremlins().run()

    expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {
      ignoreReturnCode: true,
    })
    expect(core.info).toHaveBeenCalledWith(expect.stringContaining('0.8.0'))
  })

  it('skips --ci-output without GITHUB_OUTPUT', async () => {
    await newGremlins().run()

    expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {
      ignoreReturnCode: true,
    })
    expect(core.info).toHaveBeenCalledWith(
      expect.stringContaining('GITHUB_OUTPUT')
    )
  })

  it('fails with the exit code and a link to the exit code reference', async () => {
    vi.mocked(exec).mockResolvedValue(130)
    const gremlins = newGremlins()

    await expect(gremlins.run()).rejects.toThrow(
      'Gremlins exited with code 130, see https://gremlins.dev/latest/usage/commands/unleash/#exit-codes'
    )
  })

  it('resolves with exit code 0', async () => {
    const gremlins = newGremlins()

    await expect(gremlins.run()).resolves.toBe(0)
  })
})
