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
import * as http from 'http'
import { anyString, instance, mock, reset, when } from 'ts-mockito'
import { afterEach, describe, expect, it } from 'vitest'

import { Version, githubClient } from '../src/version'
import FULL_RELEASE_RESPONSE from './fixtures/full_releases.json' with { type: 'json' }
import SINGLE_RELEASE_RESPONSE from './fixtures/single_release.json' with { type: 'json' }

describe('version', () => {
  const RELEASES = 'https://api.github.com/repos/go-gremlins/gremlins/releases'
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

  function page<T>(result: T, link?: string): TypedResponse<T> {
    const r = response(200, result)
    return link ? { ...r, headers: { ...r.headers, link } } : r
  }

  it('resolves a range against releases on later pages', async () => {
    const page2 = `${RELEASES}?per_page=100&page=2`
    when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
      page(
        [{ tag_name: 'v0.7.0' }],
        `<${page2}>; rel="next", <${page2}>; rel="last"`
      )
    )
    when(httpClientMock.getJson(page2)).thenResolve(
      page(
        [{ tag_name: 'v0.2.2' }],
        `<${RELEASES}?per_page=100&page=1>; rel="prev"`
      )
    )

    const version = new Version('~0.2', instance(httpClientMock))

    expect(await version.get()).toEqual('v0.2.2')
  })

  it('throws when a later page of releases fails', async () => {
    const page2 = `${RELEASES}?per_page=100&page=2`
    when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
      page([{ tag_name: 'v0.7.0' }], `<${page2}>; rel="next"`)
    )
    when(httpClientMock.getJson(page2)).thenResolve(response(500, []))

    const version = new Version('~0.7', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow(
      'Cannot find Gremlins releases.'
    )
  })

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

  it('returns specific release', async () => {
    const mockedResponse = response(200, SINGLE_RELEASE_RESPONSE)
    when(
      httpClientMock.getJson(
        'https://api.github.com/repos/go-gremlins/gremlins/releases/tags/v2.3.4'
      )
    ).thenResolve(mockedResponse)

    const version = new Version('v2.3.4', instance(httpClientMock))
    const release = await version.get()

    expect(release).not.toBeNull()
    expect(release).toEqual('v2.3.4')
  })

  it('returns specific release when the version has no leading v', async () => {
    when(httpClientMock.getJson(`${RELEASES}/tags/v2.3.4`)).thenResolve(
      response(200, SINGLE_RELEASE_RESPONSE)
    )

    const version = new Version('2.3.4', instance(httpClientMock))

    expect(await version.get()).toEqual('v2.3.4')
  })

  it('returns max satisfying release, when range is specified', async () => {
    const mockedResponse = response(200, FULL_RELEASE_RESPONSE)
    when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
      mockedResponse
    )

    const version = new Version('~2.3', instance(httpClientMock))
    const release = await version.get()

    expect(release).not.toBeNull()
    expect(release).toEqual('v2.3.4')
  })

  it('returns the raw release', async () => {
    const mockedResponse = response(200, SINGLE_RELEASE_RESPONSE)
    when(
      httpClientMock.getJson(
        'https://api.github.com/repos/go-gremlins/gremlins/releases/tags/v2.3.4'
      )
    ).thenResolve(mockedResponse)

    const version = new Version('v2.3.4', instance(httpClientMock))
    const release = await version.getRaw()

    expect(release).not.toBeNull()
    expect(release).toEqual('2.3.4')
  })

  it('throws when range cannot be satisfied', async () => {
    const mockedResponse = response(200, FULL_RELEASE_RESPONSE)
    when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
      mockedResponse
    )

    const version = new Version('~100', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow()
  })

  it('throws when latest cannot be matched', async () => {
    when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(
      response(200, { tag_name: 'not valid' })
    )

    const version = new Version('latest', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow(
      'Impossible to find latest release.'
    )
  })

  it('throws when specific release is not found', async () => {
    const mockedResponse = response(404, [])
    when(httpClientMock.getJson(anyString())).thenResolve(mockedResponse)

    const version = new Version('v1.2.3', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow()
  })

  it('throws when specific release is not found (raw)', async () => {
    const mockedResponse = response(404, [])
    when(httpClientMock.getJson(anyString())).thenResolve(mockedResponse)

    const version = new Version('v1.2.3', instance(httpClientMock))

    await expect(version.getRaw()).rejects.toThrow()
  })

  it('throws when there are no releases (NOT FOUND)', async () => {
    const mockedResponse = response(404, [])
    when(httpClientMock.getJson(anyString())).thenResolve(mockedResponse)

    const version = new Version('latest', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow()
  })

  it('throws when there are no releases (empty list)', async () => {
    const mockedResponse = response(200, [])
    when(httpClientMock.getJson(anyString())).thenResolve(mockedResponse)

    const version = new Version('~1', instance(httpClientMock))

    await expect(version.get()).rejects.toThrow()
  })

  it('authenticates requests when a token is given', () => {
    const options: http.RequestOptions = { headers: {} }

    for (const h of githubClient('secret').handlers) h.prepareRequest(options)

    expect(options.headers).toEqual({ Authorization: 'Bearer secret' })
  })

  it('sends anonymous requests when no token is given', () => {
    expect(githubClient('').handlers).toEqual([])
  })
})
