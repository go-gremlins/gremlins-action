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

import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import * as core from '@actions/core'
import { downloadTool } from '@actions/tool-cache'
import { createVerifier } from 'sigstore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { verifySignature } from '../src/signature'

vi.mock('@actions/core')
vi.mock('@actions/tool-cache')
vi.mock('sigstore', () => ({ createVerifier: vi.fn() }))

const CHECKSUMS_URL = 'https://example.test/v0.10.0/checksums.txt'
const CHECKSUMS = Buffer.from('abc  file\n')
const BUNDLE = { messageSignature: { signature: 'c2ln' } }

describe('verifySignature', () => {
  const verify = vi.fn()
  let bundlePath: string

  const check = async (release = '0.10.0'): Promise<void> =>
    verifySignature(CHECKSUMS, release, CHECKSUMS_URL)

  beforeEach(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gremlins-sig-'))
    bundlePath = path.join(dir, 'bundle.json')
    fs.writeFileSync(bundlePath, JSON.stringify(BUNDLE))
    verify.mockReset()
    vi.mocked(downloadTool).mockResolvedValue(bundlePath)
    vi.mocked(createVerifier).mockResolvedValue({ verify })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('verifies the bundle against the exact release identity', async () => {
    vi.stubEnv('RUNNER_TEMP', '/runner/temp')

    await check()

    expect(downloadTool).toHaveBeenCalledWith(`${CHECKSUMS_URL}.sigstore.json`)
    expect(createVerifier).toHaveBeenCalledWith({
      certificateIssuer: 'https://token.actions.githubusercontent.com',
      certificateIdentityURI:
        '^https://github\\.com/go-gremlins/gremlins/\\.github/workflows/release\\.yml@refs/tags/v0\\.10\\.0$',
      tufCachePath: path.join('/runner/temp', 'gremlins-sigstore'),
    })
    expect(verify).toHaveBeenCalledWith(BUNDLE, CHECKSUMS)
    expect(core.info).toHaveBeenCalledWith('Verified the signature of checksums.txt')
    expect(core.warning).not.toHaveBeenCalled()
  })

  it('keeps the keys in the OS temp directory without RUNNER_TEMP', async () => {
    vi.stubEnv('RUNNER_TEMP', '')

    await check()

    expect(createVerifier).toHaveBeenCalledWith(
      expect.objectContaining({ tufCachePath: path.join(os.tmpdir(), 'gremlins-sigstore') })
    )
  })

  it.each(['0.7.0', '0.9.1'])('only logs for %s, which has no signature', async (release) => {
    await check(release)

    expect(downloadTool).not.toHaveBeenCalled()
    expect(core.info).toHaveBeenCalledWith(
      `Gremlins ${release} has no signature to check: releases are signed since 0.9.2`
    )
  })

  it('checks the first signed release', async () => {
    await check('0.9.2')

    expect(verify).toHaveBeenCalled()
  })

  it('fails when the bundle cannot be downloaded, even without keys', async () => {
    vi.mocked(downloadTool).mockRejectedValue(new Error('Unexpected HTTP response: 404'))
    vi.mocked(createVerifier).mockRejectedValue(new Error('offline'))

    await expect(check()).rejects.toThrow(
      'Cannot verify the signature of checksums.txt: Unexpected HTTP response: 404'
    )
  })

  it('fails when the bundle is not JSON', async () => {
    fs.writeFileSync(bundlePath, '<html>')

    await expect(check()).rejects.toThrow('Cannot verify the signature of checksums.txt: ')
  })

  it('fails when the signature does not verify', async () => {
    verify.mockImplementation(() => {
      throw new Error('signature verification failed')
    })

    await expect(check()).rejects.toThrow(
      'Cannot verify the signature of checksums.txt: signature verification failed'
    )
    expect(core.warning).not.toHaveBeenCalled()
  })

  // The release's own provenance is one: same signer, but not over checksums.txt.
  it('fails when the bundle is an attestation, which sigstore verifies without the file', async () => {
    fs.writeFileSync(bundlePath, '{"dsseEnvelope":{"payload":"e30="}}')

    await expect(check()).rejects.toThrow(
      'Cannot verify the signature of checksums.txt: the bundle is not a file signature'
    )
    expect(core.info).not.toHaveBeenCalled()
  })

  it('warns and carries on when the keys cannot be fetched', async () => {
    vi.mocked(createVerifier).mockRejectedValue(new Error('error refreshing TUF metadata'))

    await expect(check()).resolves.toBeUndefined()

    expect(verify).not.toHaveBeenCalled()
    expect(core.warning).toHaveBeenCalledWith(
      "Signature of checksums.txt not checked, Sigstore's keys are not available: error refreshing TUF metadata"
    )
  })
})
