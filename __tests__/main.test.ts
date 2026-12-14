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
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Artifact } from '../src/artifact'
import { Gremlins } from '../src/gremlins'
import { Version, githubClient } from '../src/version'

vi.mock('@actions/core')
const thrown: { value: unknown } = vi.hoisted(() => ({ value: undefined }))
vi.mock('../src/context', () => ({
  // function, not arrow: main constructs it with `new`
  Context: vi.fn(function () {
    if (thrown.value !== undefined) throw thrown.value
    return { getInputs: () => ({ version: 'latest', token: 'secret' }) }
  }),
}))
vi.mock('../src/version', () => ({
  githubClient: vi.fn(),
  Version: vi.fn(function () {}),
}))
vi.mock('../src/artifact', () => ({ Artifact: vi.fn(function () {}) }))
vi.mock('../src/gremlins', () => ({
  Gremlins: vi.fn(function () {
    return { run: vi.fn() }
  }),
}))

describe('main', () => {
  // main runs on import, so each test needs a fresh module
  beforeEach(() => vi.resetModules())

  it('fails the step with the message of a thrown Error', async () => {
    thrown.value = new Error('boom')
    await import('../src/main')
    await vi.waitFor(() => expect(core.setFailed).toHaveBeenCalledWith('boom'))
  })

  it('fails the step with a thrown non-Error value', async () => {
    thrown.value = 'boom'
    await import('../src/main')
    await vi.waitFor(() => expect(core.setFailed).toHaveBeenCalledWith('boom'))
  })

  it('shares one Version, queried with the token, between download and run', async () => {
    thrown.value = undefined
    vi.clearAllMocks()
    await import('../src/main')
    await vi.waitFor(() => expect(Gremlins).toHaveBeenCalled())
    expect(githubClient).toHaveBeenCalledWith('secret')
    const version = vi.mocked(Version).mock.instances[0]
    expect(vi.mocked(Artifact).mock.calls[0][1]).toBe(version)
    expect(vi.mocked(Gremlins).mock.calls[0][2]).toBe(version)
  })
})
