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

import * as httpm from '@actions/http-client'
import { TypedResponse } from '@actions/http-client/lib/interfaces'
import { anything, instance, mock, reset, verify, when } from 'ts-mockito'
import { afterEach, describe, expect, it } from 'vitest'

import { Version } from '../src/version'
import SINGLE_RELEASE_RESPONSE from './fixtures/single_release.json' with { type: 'json' }

describe('version', () => {
  const RELEASES = 'https://github.com/go-gremlins/gremlins/releases'
  const REFS = 'https://github.com/go-gremlins/gremlins.git/info/refs?service=git-upload-pack'
  const REFS_BODY = [
    '001e# service=git-upload-pack',
    '00000155aaaa HEAD\0multi_ack symref=HEAD:refs/heads/main',
    '003daaaa refs/heads/main',
    '003daaaa refs/tags/nightly',
    '003daaaa refs/tags/v0.10.0',
    '003daaaa refs/tags/v0.11.0-rc.1',
    '003daaaa refs/tags/v0.2.2',
    '003daaaa refs/tags/v0.6.0',
    '003daaaa refs/tags/v0.6.0^{}',
    '003daaaa refs/tags/v0.9.2',
    '0000',
  ].join('\n')
  const httpClientMock = mock(httpm.HttpClient)

  afterEach(() => {
    reset(httpClientMock)
  })

  function response<T>(status: number, result: T): TypedResponse<T> {
    return {
      statusCode: status,
      result,
      headers: {
        'content-type': 'application/json',
      },
    }
  }

  function mockRefs(statusCode: number, body: string): void {
    when(httpClientMock.get(REFS)).thenResolve({
      message: { statusCode },
      readBody: async () => body,
    } as httpm.HttpClientResponse)
  }

  function mockChecksums(tag: string, statusCode: number): void {
    when(httpClientMock.head(`${RELEASES}/download/${tag}/checksums.txt`)).thenResolve({
      message: { statusCode },
      readBody: async () => '',
    } as httpm.HttpClientResponse)
  }

  it('returns latest release', async () => {
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(
      response(200, SINGLE_RELEASE_RESPONSE)
    )

    const version = new Version('latest', instance(httpClientMock))
    const release = await version.get()

    expect(release).toEqual('v2.3.4')
  })

  it('returns latest release when version is empty', async () => {
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(
      response(200, SINGLE_RELEASE_RESPONSE)
    )

    const version = new Version('', instance(httpClientMock))

    expect(await version.get()).toEqual('v2.3.4')
  })

  it('throws when latest cannot be matched', async () => {
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(
      response(200, { tag_name: 'not valid' })
    )

    const version = new Version('latest', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow('Impossible to find latest release.')
  })

  it.each([
    ['a 404', 404],
    ['a 200 that is not JSON', 200],
  ])('throws when latest answers with %s', async (_name, status) => {
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(response(status, null))

    await expect(new Version('latest', instance(httpClientMock)).get()).rejects.toThrow(
      'Cannot find Gremlins releases.'
    )
  })

  it('does not show the error page latest answers with', async () => {
    const error = new httpm.HttpClientError('<html>Blocked by proxy</html>', 403)
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenReject(error)

    await expect(new Version('latest', instance(httpClientMock)).get()).rejects.toThrow(
      'Cannot find Gremlins releases.'
    )
  })

  it('passes network errors through when looking up latest', async () => {
    const error = new Error('getaddrinfo ENOTFOUND github.com')
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenReject(error)

    await expect(new Version('latest', instance(httpClientMock)).get()).rejects.toBe(error)
  })

  it.each(['v2.3.4', '2.3.4'])('uses the exact version %s without a request', async (want) => {
    const version = new Version(want, instance(httpClientMock))

    expect(await version.get()).toEqual('v2.3.4')
    expect(await version.getRaw()).toEqual('2.3.4')
    verify(httpClientMock.getJson(anything())).never()
    verify(httpClientMock.get(anything())).never()
  })

  it.each([
    ['~0.6', 'v0.6.0'],
    ['0.9', 'v0.9.2'],
    ['>=0.2', 'v0.10.0'],
  ])('resolves the range %s to %s', async (range, want) => {
    mockRefs(200, REFS_BODY)
    mockChecksums(want, 200)

    expect(await new Version(range, instance(httpClientMock)).get()).toEqual(want)
  })

  it('skips a tag whose release is not published yet', async () => {
    mockRefs(200, REFS_BODY)
    mockChecksums('v0.10.0', 404)
    mockChecksums('v0.9.2', 200)

    expect(await new Version('>=0.2', instance(httpClientMock)).get()).toEqual('v0.9.2')
  })

  it('throws when no tag in the range is published', async () => {
    mockRefs(200, REFS_BODY)
    mockChecksums('v0.6.0', 404)

    await expect(new Version('~0.6', instance(httpClientMock)).get()).rejects.toThrow(
      'Impossible to find version ~0.6'
    )
  })

  it('does not fall back to an older version on a server error', async () => {
    mockRefs(200, REFS_BODY)
    mockChecksums('v0.10.0', 503)
    mockChecksums('v0.9.2', 200)

    expect(await new Version('>=0.2', instance(httpClientMock)).get()).toEqual('v0.10.0')
  })

  it.each([
    ['no tag satisfies the range', 200, REFS_BODY, '~100', 'Impossible to find version ~100'],
    ['the answer lists no refs', 200, '<html></html>', '~0.6', 'Impossible to find version ~0.6'],
    ['the refs request fails', 500, REFS_BODY, '~0.6', 'Cannot find Gremlins releases.'],
  ])('throws when %s', async (_name, status, body, range, want) => {
    mockRefs(status, body)

    await expect(new Version(range, instance(httpClientMock)).get()).rejects.toThrow(want)
  })
})
