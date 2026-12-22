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
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import { addPath } from '@actions/core'
import { HTTPError, cacheDir, downloadTool, extractTar, find } from '@actions/tool-cache'
import { instance, mock, reset, when } from 'ts-mockito'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Artifact } from '../src/artifact'
import { Context } from '../src/context'
import { verifySignature } from '../src/signature'
import { Version } from '../src/version'

// Automocking would drop the status code HTTPError carries.
vi.mock('@actions/tool-cache', async (importOriginal) => ({
  HTTPError: (await importOriginal<typeof import('@actions/tool-cache')>()).HTTPError,
  cacheDir: vi.fn(),
  downloadTool: vi.fn(),
  extractTar: vi.fn(),
  find: vi.fn(),
}))
vi.mock('@actions/core')
vi.mock('../src/signature')

const WANT_TOOL_NAME = 'gremlins'
const WANT_VERSION = '1.2.3'
const WANT_ARCH = 'amd64'
const WANT_ARTIFACT_BASE_URL = `https://github.com/go-gremlins/gremlins/releases/download/v${WANT_VERSION}`
const WANT_EXTRATED_PATH = 'extracted'
const WANT_CACHED_PATH = 'cached'

describe('artifact', () => {
  const versionMock = mock(Version)
  const context = mock(Context)
  const mockDownTool = vi.mocked(downloadTool)
  const mockExtractTar = vi.mocked(extractTar)
  const mockCacheDir = vi.mocked(cacheDir)
  const mockFind = vi.mocked(find)
  const mockAddPath = vi.mocked(addPath)
  const linuxFilename = `gremlins_${WANT_VERSION}_linux_${WANT_ARCH}.tar.gz`
  const windowsFilename = `gremlins_${WANT_VERSION}_windows_${WANT_ARCH}.tar.gz`
  const wantChecksumsUrl = `${WANT_ARTIFACT_BASE_URL}/checksums.txt`
  let WANT_ARCHIVE_PATH: string
  let checksumsPath: string

  const sha256 = (file: string): string =>
    createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  const writeChecksums = (content: string): void => fs.writeFileSync(checksumsPath, content)
  const newArtifact = (): Artifact => new Artifact(instance(context), instance(versionMock))

  beforeEach(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gremlins-art-'))
    WANT_ARCHIVE_PATH = path.join(dir, 'archive')
    checksumsPath = path.join(dir, 'checksums.txt')
    fs.writeFileSync(WANT_ARCHIVE_PATH, 'fake archive')
    const hash = sha256(WANT_ARCHIVE_PATH)
    writeChecksums(`${hash}  ${linuxFilename}\n${hash}  ${windowsFilename}\n`)

    when(versionMock.getRaw()).thenResolve(WANT_VERSION)
    when(context.arch()).thenReturn(WANT_ARCH)
    mockDownTool.mockImplementation(async (url) =>
      url.endsWith('/checksums.txt') ? checksumsPath : WANT_ARCHIVE_PATH
    )
    mockCacheDir.mockResolvedValue(WANT_CACHED_PATH)
    mockFind.mockReturnValue('')
    mockExtractTar.mockResolvedValue(WANT_EXTRATED_PATH)
  })

  afterEach(() => {
    reset(versionMock)
    reset(context)
  })

  it('downloads and caches the correct linux artifact', async () => {
    when(context.platform()).thenReturn('linux')

    const art = new Artifact(instance(context), instance(versionMock))

    const wantFilename = `gremlins_${WANT_VERSION}_linux_${WANT_ARCH}.tar.gz`
    const wantUrl = `${WANT_ARTIFACT_BASE_URL}/${wantFilename}`
    const wantExePath = path.join(WANT_CACHED_PATH, WANT_TOOL_NAME)

    expect(await art.getExePath()).toEqual(wantExePath)
    expect(mockDownTool).toHaveBeenCalledTimes(2)
    expect(mockDownTool).toHaveBeenCalledWith(wantUrl)
    expect(mockDownTool).toHaveBeenCalledWith(wantChecksumsUrl)
    expect(mockExtractTar).toHaveBeenCalledTimes(1)
    expect(mockExtractTar).toHaveBeenCalledWith(WANT_ARCHIVE_PATH)
    expect(mockCacheDir).toHaveBeenCalledTimes(1)
    expect(mockCacheDir).toHaveBeenCalledWith(
      WANT_EXTRATED_PATH,
      WANT_TOOL_NAME,
      WANT_VERSION,
      WANT_ARCH
    )
    expect(mockAddPath).toHaveBeenCalledWith(WANT_CACHED_PATH)
  })

  it('downloads and caches the correct windows artifact', async () => {
    when(context.platform()).thenReturn('windows')

    const art = new Artifact(instance(context), instance(versionMock))

    const wantFilename = `gremlins_${WANT_VERSION}_windows_${WANT_ARCH}.tar.gz`
    const wantUrl = `${WANT_ARTIFACT_BASE_URL}/${wantFilename}`
    const wantExePath = path.join(WANT_CACHED_PATH, `${WANT_TOOL_NAME}.exe`)

    expect(await art.getExePath()).toEqual(wantExePath)
    expect(mockDownTool).toHaveBeenCalledTimes(2)
    expect(mockDownTool).toHaveBeenCalledWith(wantUrl)
    expect(mockDownTool).toHaveBeenCalledWith(wantChecksumsUrl)
    expect(mockExtractTar).toHaveBeenCalledTimes(1)
    expect(mockExtractTar).toHaveBeenCalledWith(WANT_ARCHIVE_PATH)
    expect(mockCacheDir).toHaveBeenCalledTimes(1)
    expect(mockCacheDir).toHaveBeenCalledWith(
      WANT_EXTRATED_PATH,
      WANT_TOOL_NAME,
      WANT_VERSION,
      WANT_ARCH
    )
    expect(mockAddPath).toHaveBeenCalledWith(WANT_CACHED_PATH)
  })

  it('fails without extracting when the checksum does not match', async () => {
    when(context.platform()).thenReturn('linux')
    const wrong = '0'.repeat(64)
    writeChecksums(`${wrong}  ${linuxFilename}\n`)

    await expect(newArtifact().getExePath()).rejects.toThrow(
      `checksum mismatch for ${linuxFilename}: expected ${wrong}, got ${sha256(WANT_ARCHIVE_PATH)}`
    )
    expect(mockExtractTar).not.toHaveBeenCalled()
    expect(mockCacheDir).not.toHaveBeenCalled()
  })

  it('fails when the archive is not listed in checksums.txt', async () => {
    when(context.platform()).thenReturn('linux')
    writeChecksums(`${sha256(WANT_ARCHIVE_PATH)}  x_${linuxFilename}\n`)

    await expect(newArtifact().getExePath()).rejects.toThrow(
      `${linuxFilename} is not listed in checksums.txt`
    )
    expect(mockExtractTar).not.toHaveBeenCalled()
  })

  it('fails when checksums.txt cannot be downloaded', async () => {
    when(context.platform()).thenReturn('linux')
    mockDownTool.mockImplementation(async (url) => {
      if (url.endsWith('/checksums.txt')) {
        throw new Error('Unexpected HTTP response: 404')
      }
      return WANT_ARCHIVE_PATH
    })

    await expect(newArtifact().getExePath()).rejects.toThrow('404')
    expect(mockExtractTar).not.toHaveBeenCalled()
  })

  it('names the version, platform and URL when the archive does not exist', async () => {
    when(context.platform()).thenReturn('linux')
    mockDownTool.mockRejectedValue(new HTTPError(404))

    await expect(newArtifact().getExePath()).rejects.toThrow(
      `Cannot find Gremlins ${WANT_VERSION} for linux/${WANT_ARCH}: ${WANT_ARTIFACT_BASE_URL}/${linuxFilename}`
    )
  })

  it('passes other download errors through', async () => {
    when(context.platform()).thenReturn('linux')
    const error = new HTTPError(503)
    mockDownTool.mockRejectedValue(error)

    await expect(newArtifact().getExePath()).rejects.toBe(error)
  })

  it('accepts uppercase hashes and CRLF line endings', async () => {
    when(context.platform()).thenReturn('linux')
    writeChecksums(`${sha256(WANT_ARCHIVE_PATH).toUpperCase()}  ${linuxFilename}\r\n\r\n`)

    await newArtifact().getExePath()
    expect(mockExtractTar).toHaveBeenCalledWith(WANT_ARCHIVE_PATH)
  })

  it('checks the signature on the exact bytes of checksums.txt', async () => {
    when(context.platform()).thenReturn('linux')
    writeChecksums(`${sha256(WANT_ARCHIVE_PATH)}  ${linuxFilename}\r\n`)

    await newArtifact().getExePath()

    expect(verifySignature).toHaveBeenCalledWith(
      fs.readFileSync(checksumsPath),
      WANT_VERSION,
      wantChecksumsUrl
    )
  })

  it('fails without extracting when the signature is wrong, even if the checksum matches', async () => {
    when(context.platform()).thenReturn('linux')
    vi.mocked(verifySignature).mockRejectedValueOnce(new Error('bad signature'))

    await expect(newArtifact().getExePath()).rejects.toThrow('bad signature')
    expect(mockExtractTar).not.toHaveBeenCalled()
    expect(mockCacheDir).not.toHaveBeenCalled()
  })

  it('returns cached if windows artifact is cached', async () => {
    when(context.platform()).thenReturn('windows')
    mockFind.mockReturnValue(WANT_CACHED_PATH)

    const art = new Artifact(instance(context), instance(versionMock))

    const wantExePath = path.join(WANT_CACHED_PATH, `${WANT_TOOL_NAME}.exe`)

    expect(await art.getExePath()).toEqual(wantExePath)
    expect(mockDownTool).toHaveBeenCalledTimes(0)
    expect(mockExtractTar).toHaveBeenCalledTimes(0)
    expect(mockCacheDir).toHaveBeenCalledTimes(0)
    expect(mockAddPath).toHaveBeenCalledWith(WANT_CACHED_PATH)
  })

  it('returns cached if linux artifact is cached', async () => {
    when(context.platform()).thenReturn('linux')
    mockFind.mockReturnValue(WANT_CACHED_PATH)

    const art = new Artifact(instance(context), instance(versionMock))

    const wantExePath = path.join(WANT_CACHED_PATH, WANT_TOOL_NAME)

    expect(await art.getExePath()).toEqual(wantExePath)
    expect(mockDownTool).toHaveBeenCalledTimes(0)
    expect(mockExtractTar).toHaveBeenCalledTimes(0)
    expect(mockCacheDir).toHaveBeenCalledTimes(0)
    expect(mockAddPath).toHaveBeenCalledWith(WANT_CACHED_PATH)
  })
})
