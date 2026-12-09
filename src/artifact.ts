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
import { cacheDir, downloadTool, extractTar, find } from '@actions/tool-cache'
import { createHash } from 'crypto'
import { readFile } from 'fs/promises'
import * as path from 'path'

import { Context } from './context'
import { Version, githubClient } from './version'

const TOOL_NAME = 'gremlins'
const DOWNLOAD_URL = 'https://github.com/go-gremlins/gremlins/releases/download'

export class Artifact {
  private version: Version

  constructor(
    private context: Context,
    private v?: Version
  ) {
    if (!v) {
      const { version, token } = context.getInputs()
      this.version = new Version(version, githubClient(token))
    } else {
      this.version = v
    }
  }

  async getExePath(): Promise<string> {
    const release = await this.version.getRaw()
    const platform = this.context.platform()
    const arch = this.context.arch()
    const filename = `gremlins_${release}_${platform}_${arch}.tar.gz`
    const cached = find(TOOL_NAME, release, arch)
    if (cached && cached !== '') {
      core.info(`Found in cache @ ${cached}`)
      core.addPath(cached)
      core.info('Added gremlins to the path')

      return path.join(cached, this.getToolName(platform))
    }
    const gremlinsExtractedFolder = await this.extractToFolder(
      release,
      filename
    )
    const cachedPath = await cacheDir(
      gremlinsExtractedFolder,
      TOOL_NAME,
      release,
      arch
    )
    core.info('Added gremlins to the cache')

    const exePath = path.join(cachedPath, this.getToolName(platform))
    core.addPath(cachedPath)
    core.info('Added gremlins to the path')

    core.info(`Successfully setup Gremlins version ${release}`)

    return exePath
  }

  private async extractToFolder(
    release: string,
    filename: string
  ): Promise<string> {
    const baseUrl = `${DOWNLOAD_URL}/v${release}`
    const url = `${baseUrl}/${filename}`
    const gremlinsPath = await downloadTool(url)
    core.info(`Downloaded from ${url}`)
    await this.verifyChecksum(
      gremlinsPath,
      filename,
      `${baseUrl}/checksums.txt`
    )
    const gremlinsExtractedFolder = await extractTar(gremlinsPath)
    core.debug(`Extracted to ${gremlinsExtractedFolder}`)

    return gremlinsExtractedFolder
  }

  private async verifyChecksum(
    archivePath: string,
    filename: string,
    checksumsUrl: string
  ): Promise<void> {
    const checksums = await readFile(await downloadTool(checksumsUrl), 'utf8')
    const expected = checksums
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/))
      .find(([, name]) => name === filename)?.[0]
    if (!expected) {
      throw new Error(`${filename} is not listed in checksums.txt`)
    }
    const actual = createHash('sha256')
      .update(await readFile(archivePath))
      .digest('hex')
    if (actual !== expected.toLowerCase()) {
      throw new Error(
        `checksum mismatch for ${filename}: expected ${expected}, got ${actual}`
      )
    }
    core.info(`Verified ${filename} against checksums.txt`)
  }

  private getToolName(platform: string): string {
    return platform === 'windows' ? `${TOOL_NAME}.exe` : TOOL_NAME
  }
}
