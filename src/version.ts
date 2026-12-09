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
import * as httpm from '@actions/http-client'
import { BearerCredentialHandler } from '@actions/http-client/lib/auth'
import * as semver from 'semver'

const RELEASES_URL = `https://api.github.com/repos/go-gremlins/gremlins/releases`
const USER_AGENT = 'gremlins-action'

interface GitHubRelease {
  tag_name: string
}

/**
 * Creates a client for the GitHub API. An empty token sends anonymous
 * requests, which are subject to a much lower rate limit.
 */
export function githubClient(token: string): httpm.HttpClient {
  const handlers = token ? [new BearerCredentialHandler(token)] : []

  return new httpm.HttpClient(USER_AGENT, handlers)
}

/** Returns the `rel="next"` URL of a GitHub `Link` header, if any. */
function nextPageUrl(link: string | undefined): string | undefined {
  return link?.match(/<([^>]+)>;\s*rel="next"/)?.[1]
}

export class Version {
  private readonly version: Promise<string>
  private readonly httpClient: httpm.HttpClient

  // Takes a wantVer that can be 'latest', empty string, or it can be a specific
  // wantVer or a parametrized wantVer. Please, refer to semver documentation
  // for the range syntax:
  // https://github.com/npm/node-semver#advanced-range-syntax
  constructor(
    private wantVer: string,
    private client?: httpm.HttpClient
  ) {
    if (!client) {
      this.httpClient = new httpm.HttpClient(USER_AGENT)
    } else {
      this.httpClient = client
    }
    this.version = this.getRelease(wantVer)
  }

  // Returns the found version in the format 'vX.Y.Z'.
  async get(): Promise<string> {
    core.info(`Found ${await this.version} release`)

    return this.version
  }

  async getRaw(): Promise<string> {
    const v = semver.clean(await this.get())
    if (!v) {
      throw Error('Panic: this should never happen.')
    }

    return v
  }

  private async getRelease(version: string): Promise<string> {
    if (!semver.valid(version)) {
      return await this.resolveVersion(version)
    }

    // Gremlins tags carry the v; semver.valid strips it if the user typed it.
    const url = `${RELEASES_URL}/tags/v${semver.valid(version)}`
    const res = await this.httpClient.getJson<GitHubRelease>(url)
    if (!res?.result || res?.statusCode < 200 || res?.statusCode >= 300) {
      throw Error(`Cannot find Gremlins release ${version}`)
    }

    return res?.result?.tag_name
  }

  private async resolveVersion(version: string): Promise<string> {
    if (version === 'latest' || version === '') {
      return await this.getLatestTag()
    }

    const allTags = await this.getAllTags()
    const v = semver.maxSatisfying(allTags, version)
    if (!v) {
      throw Error(`Impossible to find version ${version}`)
    }

    return v
  }

  private async getLatestTag(): Promise<string> {
    const url = `${RELEASES_URL}/latest`
    const res = await this.httpClient.getJson<GitHubRelease>(url)
    if (!res?.result || res?.statusCode < 200 || res?.statusCode >= 300) {
      throw Error('Cannot find Gremlins releases.')
    }
    if (!semver.valid(res.result.tag_name)) {
      throw Error('Impossible to find latest release.')
    }

    return res.result.tag_name
  }

  private async getAllTags(): Promise<string[]> {
    const tags: string[] = []
    let url: string | undefined = `${RELEASES_URL}?per_page=100`
    while (url) {
      const res = await this.httpClient.getJson<GitHubRelease[]>(url)
      if (!res?.result || res?.statusCode < 200 || res?.statusCode >= 300) {
        throw Error('Cannot find Gremlins releases.')
      }
      tags.push(...res.result.map((value) => value.tag_name))
      url = nextPageUrl(res.headers.link as string | undefined)
    }

    return tags
  }
}
