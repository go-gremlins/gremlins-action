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
import { ExecOptions, exec } from '@actions/exec'
import * as semver from 'semver'

import { Artifact } from './artifact'
import { Context } from './context'
import { Version } from './version'

const CI_OUTPUT_SINCE = '0.8.0'

const EXIT_CODES_URL =
  'https://gremlins.dev/latest/usage/commands/unleash/#exit-codes'

export class Gremlins {
  constructor(
    private ctx: Context,
    private artifact: Artifact,
    private version: Version
  ) {}

  async run(): Promise<number> {
    const bin = await this.artifact.getExePath()
    const inputs = this.ctx.getInputs()

    // Gremlins' exit codes carry meaning (thresholds, --fail-on, ...) that only
    // its docs explain, so fail with a pointer there instead of exec's bare code.
    const execOptions: ExecOptions = { ignoreReturnCode: true }
    // exec splits the command line itself, honouring double quotes.
    const commandLine = [
      `"${bin}" unleash`,
      await this.ciOutputFlag(),
      inputs?.args ?? '',
    ]
      .filter(Boolean)
      .join(' ')

    if (inputs?.workdir && inputs?.workdir !== '.') {
      core.info(`Using ${inputs?.workdir} as working directory`)
      execOptions.cwd = inputs?.workdir
    }

    const exitCode = await exec(commandLine, [], execOptions)
    if (exitCode !== 0) {
      throw new Error(
        `Gremlins exited with code ${exitCode}, see ${EXIT_CODES_URL}`
      )
    }
    return exitCode
  }

  // Gremlins writes the step outputs itself; the action parses nothing.
  private async ciOutputFlag(): Promise<string> {
    const outputFile = process.env.GITHUB_OUTPUT
    if (!outputFile) {
      core.info('GITHUB_OUTPUT is not set: step outputs are not set')
      return ''
    }
    const release = await this.version.getRaw()
    if (semver.lt(release, CI_OUTPUT_SINCE)) {
      core.info(
        `Gremlins ${release} cannot set step outputs: they need ${CI_OUTPUT_SINCE} or newer`
      )
      return ''
    }

    return `--ci-output "${outputFile}"`
  }
}
