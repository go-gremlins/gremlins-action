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

import { Artifact } from './artifact'
import { TestMapCache } from './cache'
import { Context } from './context'
import { Gremlins } from './gremlins'
import { Version, githubClient } from './version'

async function run(): Promise<void> {
  try {
    const context = new Context()
    const { version, token } = context.getInputs()
    // One Version, so the release is looked up once for download and flags.
    const v = new Version(version, githubClient(token))
    const artifact = new Artifact(context, v)
    const gremlins = new Gremlins(context, artifact, v)
    const cache = new TestMapCache(context, v)
    await cache.restore()
    try {
      await gremlins.run()
    } finally {
      // A run that fails its thresholds still builds a valid map.
      await cache.save()
    }
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error))
  }
}

run()
