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
import { exec } from '@actions/exec'
import { instance, mock, reset, when } from 'ts-mockito'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Artifact } from '../src/artifact'
import { Context } from '../src/context'
import { Gremlins } from '../src/gremlins'

vi.mock('@actions/exec')

describe('gremlins', () => {
  const context = mock(Context)
  const artifact = mock(Artifact)

  afterEach(() => {
    reset(context)
    reset(artifact)
  })

  beforeEach(() => {
    when(artifact.getExePath()).thenResolve('path/to/go')
    vi.mocked(exec).mockResolvedValue(0)
  })

  it('runs gremlins unleash', async () => {
    const gremlins = new Gremlins(instance(context), instance(artifact))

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
    })

    const gremlins = new Gremlins(instance(context), instance(artifact))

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
    })

    const gremlins = new Gremlins(instance(context), instance(artifact))

    await gremlins.run()

    expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {
      ignoreReturnCode: true,
      cwd: 'test/dir',
    })
  })

  it('fails with the exit code and a link to the exit code reference', async () => {
    vi.mocked(exec).mockResolvedValue(130)
    const gremlins = new Gremlins(instance(context), instance(artifact))

    await expect(gremlins.run()).rejects.toThrow(
      'Gremlins exited with code 130, see https://gremlins.dev/latest/usage/commands/unleash/#exit-codes'
    )
  })

  it('resolves with exit code 0', async () => {
    const gremlins = new Gremlins(instance(context), instance(artifact))

    await expect(gremlins.run()).resolves.toBe(0)
  })
})
