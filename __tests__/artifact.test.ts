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
import { addPath } from '@actions/core'
import { HttpClient } from '@actions/http-client'
import { cacheDir, downloadTool, extractTar, find } from '@actions/tool-cache'
import { createHash } from 'crypto'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { instance, mock, reset, when } from 'ts-mockito'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Artifact } from '../src/artifact'
import { Context } from '../src/context'
import { Version, githubClient } from '../src/version'

vi.mock('@actions/tool-cache')
vi.mock('@actions/core')
vi.mock('../src/version', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/version')>()),
  githubClient: vi.fn(),
}))

const RELEASES_URL =
  'https://api.github.com/repos/go-gremlins/gremlins/releases'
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
  const writeChecksums = (content: string): void =>
    fs.writeFileSync(checksumsPath, content)
  const newArtifact = (): Artifact =>
    new Artifact(instance(context), instance(versionMock))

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

  it('accepts uppercase hashes and CRLF line endings', async () => {
    when(context.platform()).thenReturn('linux')
    writeChecksums(
      `${sha256(WANT_ARCHIVE_PATH).toUpperCase()}  ${linuxFilename}\r\n\r\n`
    )

    await newArtifact().getExePath()
    expect(mockExtractTar).toHaveBeenCalledWith(WANT_ARCHIVE_PATH)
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

  it('queries releases with the token from the inputs', async () => {
    const httpClient = mock(HttpClient)
    when(
      httpClient.getJson(`${RELEASES_URL}/tags/v${WANT_VERSION}`)
    ).thenResolve({
      statusCode: 200,
      result: { tag_name: `v${WANT_VERSION}` },
      headers: {},
    })
    vi.mocked(githubClient).mockReturnValue(instance(httpClient))
    when(context.getInputs()).thenReturn({
      version: `v${WANT_VERSION}`,
      token: 'secret',
      args: undefined,
      workdir: undefined,
    })
    when(context.platform()).thenReturn('linux')

    const art = new Artifact(instance(context))

    await art.getExePath()
    expect(githubClient).toHaveBeenCalledWith('secret')
  })
})
