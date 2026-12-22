/*
 * Copyright 2026 The Gremlins Authors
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

import { readFile } from 'fs/promises'
import * as os from 'os'
import * as path from 'path'

import * as core from '@actions/core'
import { downloadTool } from '@actions/tool-cache'
import * as semver from 'semver'
import { Bundle, BundleVerifier, createVerifier } from 'sigstore'

const SIGNED_SINCE = '0.9.2'
const ISSUER = 'https://token.actions.githubusercontent.com'
const WORKFLOW = 'https://github.com/go-gremlins/gremlins/.github/workflows/release.yml'

/**
 * Checks that the Gremlins release workflow signed this release's checksums.txt.
 *
 * Releases before 0.9.2 have no signature, which is only logged. When
 * Sigstore's keys can't be obtained, it warns and resolves, so callers must
 * still verify the checksum.
 *
 * @param checksums the exact bytes of checksums.txt
 * @param release the Gremlins version, without the leading v
 * @param checksumsUrl where checksums.txt came from; its signature sits next to it
 * @throws if the signature is missing, unreadable or not valid for this release
 */
export async function verifySignature(
  checksums: Buffer,
  release: string,
  checksumsUrl: string
): Promise<void> {
  if (semver.lt(release, SIGNED_SINCE)) {
    core.info(
      `Gremlins ${release} has no signature to check: releases are signed since ${SIGNED_SINCE}`
    )
    return
  }
  try {
    // Downloaded before the keys, so a missing signature fails even without them.
    const bundle = await downloadBundle(`${checksumsUrl}.sigstore.json`)
    const verifier = await releaseVerifier(release)
    if (!verifier) return
    verifier.verify(bundle, checksums)
  } catch (error) {
    throw new Error(`Cannot verify the signature of checksums.txt: ${message(error)}`, {
      cause: error,
    })
  }
  core.info('Verified the signature of checksums.txt')
}

async function downloadBundle(url: string): Promise<Bundle> {
  const bundle = JSON.parse(await readFile(await downloadTool(url), 'utf8')) as Bundle
  // sigstore checks an attestation without looking at the file, so the release's
  // own provenance, signed by the same workflow, would pass for any checksums.txt.
  if (!bundle.messageSignature) throw new Error('the bundle is not a file signature')
  return bundle
}

// Falls back only here: a runner that can't reach Sigstore isn't a sign of a
// tampered release, while a signature that doesn't verify is.
async function releaseVerifier(release: string): Promise<BundleVerifier | undefined> {
  try {
    return await createVerifier({
      certificateIssuer: ISSUER,
      certificateIdentityURI: exactly(`${WORKFLOW}@refs/tags/v${release}`),
      tufCachePath: path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'gremlins-sigstore'),
    })
  } catch (error) {
    core.warning(
      `Signature of checksums.txt not checked, Sigstore's keys are not available: ${message(error)}`
    )
    return undefined
  }
}

// sigstore matches the identity as a regular expression, anywhere in the string.
function exactly(text: string): string {
  return `^${text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
