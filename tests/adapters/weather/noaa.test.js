// The NOAA forecast for a point (D134): the service's two answers read into periods. The answers
// here are made in the service's documented shape (api.weather.gov, gridpoints); no network is used.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pointsUrl, readPoints, readGridData, fetchNoaaForecast, zoneOffsetMinutes } from '../../../src/adapters/weather/noaa.js';
import { createForecast, importWeather } from '../../../src/domain/weather.js';

const points = { properties: { gridId: 'VEF', gridX: 30, gridY: 120, forecastGridData: 'https://api.weather.gov/gridpoints/VEF/30,120', timeZone: 'America/Los_Angeles', relativeLocation: { properties: { city: 'Fort Irwin', state: 'CA' } } } };
const series = (uom, ...values) => ({ uom, values: values.map(([validTime, value]) => ({ validTime, value })) });
// 12 Dec 2026, Pacific time (UTC−8): 0800Z is 0000 local
const grid = { properties: {
  updateTime: '2026-12-12T05:10:00+00:00',
  temperature: series('wmoUnit:degC', ['2026-12-12T08:00:00+00:00/PT6H', 4], ['2026-12-12T14:00:00+00:00/PT6H', 9], ['2026-12-12T20:00:00+00:00/PT12H', 18]),
  dewpoint: series('wmoUnit:degC', ['2026-12-12T08:00:00+00:00/P1D', -3]),
  relativeHumidity: series('wmoUnit:percent', ['2026-12-12T08:00:00+00:00/PT12H', 60], ['2026-12-12T20:00:00+00:00/PT12H', 30]),
  windSpeed: series('wmoUnit:km_h-1', ['2026-12-12T08:00:00+00:00/PT11H', 18.52], ['2026-12-12T19:00:00+00:00/PT1H', 37.04], ['2026-12-12T20:00:00+00:00/PT12H', 9.26]),
  windDirection: series('wmoUnit:degree_(angle)', ['2026-12-12T08:00:00+00:00/PT11H', 270], ['2026-12-12T19:00:00+00:00/PT1H', 360], ['2026-12-12T20:00:00+00:00/PT12H', 90]),
  windGust: series('wmoUnit:km_h-1', ['2026-12-12T08:00:00+00:00/P1D', 27.78]),
  skyCover: series('wmoUnit:percent', ['2026-12-12T08:00:00+00:00/PT12H', 80], ['2026-12-12T20:00:00+00:00/PT12H', 10]),
  visibility: series('wmoUnit:m', ['2026-12-12T08:00:00+00:00/PT3H', 800], ['2026-12-12T11:00:00+00:00/PT21H', 16093]),
  ceilingHeight: series('wmoUnit:m', ['2026-12-12T08:00:00+00:00/PT12H', 304.8], ['2026-12-12T20:00:00+00:00/PT12H', null]),
  quantitativePrecipitation: series('wmoUnit:mm', ['2026-12-12T06:00:00+00:00/PT6H', 6], ['2026-12-12T12:00:00+00:00/PT6H', 1.2]),
  weather: { values: [
    { validTime: '2026-12-12T08:00:00+00:00/PT6H', value: [{ coverage: 'likely', weather: 'rain', intensity: 'light' }, { coverage: 'patchy', weather: 'fog', intensity: null }] },
    { validTime: '2026-12-12T14:00:00+00:00/PT6H', value: [{ coverage: 'chance', weather: 'thunderstorms', intensity: null }] },
    { validTime: '2026-12-12T20:00:00+00:00/PT12H', value: [{ coverage: null, weather: null, intensity: null }] },
  ] },
} };

describe('the NOAA forecast for a point', () => {
  it('asks for the point with at most four decimals, and reads which grid covers it', () => {
    assert.equal(pointsUrl(35.262745, -116.68401), 'https://api.weather.gov/points/35.2627,-116.684');
    assert.deepEqual(readPoints(points).value, { gridUrl: 'https://api.weather.gov/gridpoints/VEF/30,120', timeZone: 'America/Los_Angeles', office: 'VEF', place: 'Fort Irwin, CA' });
    assert.match(readPoints({ title: 'Data Unavailable For Requested Point', detail: 'Unable to provide data for requested point 48.85,2.35' }).reason, /48\.85,2\.35/);
    assert.equal(readPoints({ properties: { forecastGridData: 'https://elsewhere.example/x' } }).ok, false, 'only the service’s own address is followed');
  });
  it('reads the hours into half days of local time, keeping the worst of each', () => {
    const read = readGridData(grid, { offsetMinutes: -480 });
    assert.equal(read.ok, true);
    const [am, pm] = read.value.periods;
    assert.deepEqual([am.date, am.half, pm.date, pm.half], ['2026-12-12', '0000-1200', '2026-12-12', '1200-2400']);
    assert.deepEqual([am.temperatureMaxC, am.temperatureMinC, pm.temperatureMaxC, pm.temperatureMinC], [9, 4, 18, 18]);
    assert.deepEqual([am.windSpeedKt, am.windDirectionDeg, am.windGustKt], [20, 0, 20], 'the strongest hour, where it blew from, and a gust never below the wind');
    assert.deepEqual([pm.windSpeedKt, pm.windDirectionDeg, pm.windGustKt], [5, 90, 15]);
    assert.deepEqual([am.visibilityKm, pm.visibilityKm], [0.8, 16.1], 'the lowest visibility');
    assert.deepEqual([am.ceilingFt, 'ceilingFt' in pm], [1000, false], 'no ceiling is left out');
    assert.deepEqual([am.cloudCoverPct, pm.cloudCoverPct, am.humidityPct, am.dewPointC], [80, 10, 60, -3]);
    assert.equal(am.precipitationMm, 5.2, 'a total is spread over its hours: 4 of 6 mm fall after 0000, plus 1.2');
    assert.deepEqual([am.precipitation, am.notes, pm.precipitation], ['thunderstorm', 'Fog', 'none'], 'the most severe kind; what does not fall goes in the notes');
    assert.equal(read.value.updated, '2026-12-12T05:10:00+00:00');
    assert.equal(read.value.periods.length, 2, 'the 2 mm before midnight belong to the day before, which has no forecast: not a period');
  });
  it('gives rows the forecast takes as they are', () => {
    const forecast = createForecast({ id: 'f', name: 'NTC' }, { now: '2026-12-12T00:00:00Z' }).value.forecast;
    const all = readGridData(grid, { offsetMinutes: -480 }).value.periods;
    const result = importWeather(forecast, { periods: all }, { now: '2026-12-12T00:00:00Z' });
    assert.equal(result.ok, true, JSON.stringify(result.error?.details));
    assert.equal(result.value.forecast.periods.length, all.length);
  });
  it('leaves out a value in a unit it does not know, and says when there is nothing', () => {
    const odd = { properties: { temperature: series('wmoUnit:degF', ['2026-12-12T08:00:00+00:00/PT1H', 50]), windSpeed: series('wmoUnit:furlong_fortnight-1', ['2026-12-12T08:00:00+00:00/PT1H', 5]) } };
    assert.deepEqual(readGridData(odd).value.periods, [{ date: '2026-12-12', half: '0000-1200', temperatureMaxC: 10, temperatureMinC: 10 }]);
    assert.equal(readGridData({ properties: {} }).ok, false);
    assert.equal(readGridData(null).ok, false);
  });
  it('makes the two requests, uses the point’s own time zone, and explains what went wrong', async () => {
    const asked = [];
    const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
    const fetch = async (url) => { asked.push(url); return url.includes('/points/') ? answer(200, points) : answer(200, grid); };
    const got = await fetchNoaaForecast({ fetch, lat: 35.2627, lng: -116.684, today: '2026-12-12' });
    assert.deepEqual(asked, ['https://api.weather.gov/points/35.2627,-116.684', 'https://api.weather.gov/gridpoints/VEF/30,120']);
    assert.deepEqual([got.ok, got.value.office, got.value.place, got.value.offsetMinutes, got.value.periods[0].half], [true, 'VEF', 'Fort Irwin, CA', -480, '0000-1200']);
    assert.equal(zoneOffsetMinutes('America/Los_Angeles', '2026-07-01'), -420, 'summer time');
    assert.equal(zoneOffsetMinutes('Not/AZone', '2026-07-01'), null);
    const abroad = await fetchNoaaForecast({ fetch: async () => answer(404, { title: 'Data Unavailable For Requested Point' }), lat: 48.85, lng: 2.35 });
    assert.match(abroad.reason, /United States/);
    const offline = await fetchNoaaForecast({ fetch: async () => { throw new TypeError('Failed to fetch'); }, lat: 35, lng: -116 });
    assert.match(offline.reason, /offline|does not allow/);
    const busy = await fetchNoaaForecast({ fetch: async () => answer(503, null), lat: 35, lng: -116 });
    assert.match(busy.reason, /503/);
  });
});
