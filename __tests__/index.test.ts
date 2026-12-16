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

import { afterEach, expect, it, vi } from 'vitest'

const loaded: string[] = vi.hoisted(() => [])
vi.mock('../src/main', () => {
  loaded.push('main')
  return {}
})

afterEach(() => vi.restoreAllMocks())

it('enables source maps before it loads main', async () => {
  vi.spyOn(process, 'setSourceMapsEnabled').mockImplementation((enabled) => {
    loaded.push(`source maps ${enabled}`)
  })
  await import('../src/index')
  expect(loaded).toEqual(['source maps true', 'main'])
})
