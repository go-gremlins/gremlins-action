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
import { TypedResponse } from '@actions/http-client/lib/interfaces'
import * as semver from 'semver'

// github.com, not its API: an enterprise token is not valid there, and the
// anonymous API limit is too low for runners that share an IP.
const REPO_URL = 'https://github.com/go-gremlins/gremlins'
const LATEST_URL = `${REPO_URL}/releases/latest`
// The request `git ls-remote` makes: https://git-scm.com/docs/http-protocol
const REFS_URL = `${REPO_URL}.git/info/refs?service=git-upload-pack`
const USER_AGENT = 'gremlins-action'

interface GitHubRelease {
  tag_name: string
}

export class Version {
  private readonly version: Promise<string>
  private readonly httpClient: httpm.HttpClient

  // Takes a wantVer that can be 'latest', empty string, or it can be a specific
  // wantVer or a parametrized wantVer. Please, refer to semver documentation
  // for the range syntax:
  // https://github.com/npm/node-semver#advanced-range-syntax
  constructor(wantVer: string, client?: httpm.HttpClient) {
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
    return `v${semver.valid(version)}`
  }

  private async resolveVersion(version: string): Promise<string> {
    if (version === 'latest' || version === '') {
      return await this.getLatestTag()
    }

    const matching = (await this.getAllTags()).filter((tag) => semver.satisfies(tag, version))
    for (const tag of semver.rsort(matching)) {
      if (await this.isPublished(tag)) {
        return tag
      }
    }

    throw Error(`Impossible to find version ${version}`)
  }

  // A tag is pushed before its release is published, and has no files until then.
  private async isPublished(tag: string): Promise<boolean> {
    const res = await this.httpClient.head(`${REPO_URL}/releases/download/${tag}/checksums.txt`)
    await res.readBody()

    return res.message.statusCode !== 404
  }

  private async getLatestTag(): Promise<string> {
    const res = await this.getLatestRelease()
    if (!res?.result || res?.statusCode < 200 || res?.statusCode >= 300) {
      throw Error('Cannot find Gremlins releases.')
    }
    if (!semver.valid(res.result.tag_name)) {
      throw Error('Impossible to find latest release.')
    }

    return res.result.tag_name
  }

  private async getLatestRelease(): Promise<TypedResponse<GitHubRelease>> {
    try {
      // The page answers in JSON because getJson asks for it.
      return await this.httpClient.getJson<GitHubRelease>(LATEST_URL)
    } catch (error) {
      // Its message is the body of the answer, which can be a whole HTML page.
      if (error instanceof httpm.HttpClientError) {
        throw new Error('Cannot find Gremlins releases.', { cause: error })
      }
      throw error
    }
  }

  private async getAllTags(): Promise<string[]> {
    const res = await this.httpClient.get(REFS_URL)
    // Read before checking the status: an unread body can keep the process alive.
    const refs = await res.readBody()
    const status = res.message.statusCode ?? 0
    if (status < 200 || status >= 300) {
      throw Error('Cannot find Gremlins releases.')
    }

    // Annotated tags are listed again with a ^{} suffix, which this skips.
    return [...refs.matchAll(/refs\/tags\/([^\s^]+)$/gm)].map(([, tag]) => tag)
  }
}
