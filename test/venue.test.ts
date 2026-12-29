import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { geocodePlace } from '../server/places'
import { cleanVenueName, looksLikeVenue, venueSearchNames } from '../server/venueName'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

test('strips pitch details from venue names', () => {
  const cases: Record<string, string> = {
    'Grimsta IP 1': 'Grimsta IP',
    'Ilanda IP A-plan': 'Ilanda IP',
    'Tibblevallen (Täby SC 2)': 'Tibblevallen',
    'Lomma IP A-plan, konstgräs': 'Lomma IP',
    'Höllvikens IP K1 konstgräs': 'Höllvikens IP',
    'Klostergården, gräsplan 1': 'Klostergården',
    'Örjans Vall C': 'Örjans Vall',
    'NP3 Arena': 'NP3 Arena',
    'Malmö IP': 'Malmö IP',
    Uppsala: 'Uppsala',
  }
  for (const [input, want] of Object.entries(cases)) assert.equal(cleanVenueName(input), want)
})

test('falls back to the last comma part', () => {
  assert.deepEqual(venueSearchNames('Brovallen, Bunkeflostrand konstgräs'), [
    'Brovallen, Bunkeflostrand',
    'Bunkeflostrand',
  ])
})

test('tells venues from towns', () => {
  assert.equal(looksLikeVenue('Strandvallen'), true)
  assert.equal(looksLikeVenue('Bunkeflostrand'), false)
})

test('a provider outage is not cached as an unknown place', async () => {
  globalThis.fetch = async () => new Response('', { status: 503 })
  assert.equal(await geocodePlace('Testvallen 1'), null)
  globalThis.fetch = async () =>
    Response.json([{ lat: '59.1', lon: '18.1', display_name: 'Testvallen' }])
  const point = await geocodePlace('Testvallen 1')
  assert.equal(point?.lat, 59.1)
  assert.equal(point?.query, 'Testvallen 1')
})
