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
const WANT_ARCHIVE_PATH = 'artifact'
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

  beforeEach(() => {
    when(versionMock.getRaw()).thenResolve(WANT_VERSION)
    when(context.arch()).thenReturn(WANT_ARCH)
    mockDownTool.mockResolvedValue(WANT_ARCHIVE_PATH)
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
    expect(mockDownTool).toHaveBeenCalledTimes(1)
    expect(mockDownTool).toHaveBeenCalledWith(wantUrl)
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
    expect(mockDownTool).toHaveBeenCalledTimes(1)
    expect(mockDownTool).toHaveBeenCalledWith(wantUrl)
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
