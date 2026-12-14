import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import manifest from '../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/filter-manifest.json';
import { createBundledDraftLutLoader, loadDraftLutPipeline } from '../../src/rendering/adapters/bundledLutLoader';
import { createLutAtlas } from '../../src/rendering/reference/lutAtlas';
import firstRetained from '../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/filter-manifest.json';
import secondRetained from '../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/filter-manifest.json';
import monoRetained from '../../assets/lut-drafts/lut-authoring-0.1.0/c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6/filter-manifest.json';

// Metro's actual .lut packaging and native decode are separate device checks.
jest.mock('../../src/rendering/assets/bundledLuts', () => {
  const source = require('../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/filter-manifest.json');
  return {
    bundledLutManifest: source,
    bundledLutExpectation: { sourceSeedSha256: source.sourceSeedSha256,
      lookVersions: new Map(source.assets.map((asset: { filterId: string; lookVersion: string }) => [asset.filterId, asset.lookVersion])) },
    bundledLutModules: Object.fromEntries(source.assets.map((asset: { path: string }, index: number) => [asset.path, index + 1])),
  };
});
jest.mock('../../src/platform/files/lutAssets', () => ({ readBundledLutBytes: jest.fn(), digestLutBytes: jest.fn() }));
// Module IDs 101+, 201+ and 301+ stand for the first, second and third retained catalogs' .lut files.
jest.mock('../../src/rendering/assets/retainedLuts', () => {
  const { RETAINED_CATALOGS } = jest.requireActual('../../src/domain/filters/retainedLooks');
  const catalog = (source: { sourceSeedSha256: string; assets: { filterId: string; lookVersion: string; path: string }[] }, base: number) => {
    const looks = RETAINED_CATALOGS[source.sourceSeedSha256];
    const assets = source.assets.filter(asset => asset.filterId === 'identity' || looks[asset.filterId] === asset.lookVersion);
    return {
      manifest: { ...source, assets },
      expectation: { sourceSeedSha256: source.sourceSeedSha256,
        lookVersions: new Map(assets.map(asset => [asset.filterId, asset.lookVersion])) },
      modules: Object.fromEntries(assets.map((asset, index) => [asset.path, base + index])),
    };
  };
  const first = require('../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/filter-manifest.json');
  const second = require('../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/filter-manifest.json');
  const third = require('../../assets/lut-drafts/lut-authoring-0.1.0/c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6/filter-manifest.json');
  return { retainedLutCatalogs: {
    [first.sourceSeedSha256]: catalog(first, 101), [second.sourceSeedSha256]: catalog(second, 201),
    [third.sourceSeedSha256]: catalog(third, 301),
  } };
});
jest.mock('../../src/rendering/adapters/decodeLut', () => ({ decodeLutWithSkia: jest.fn() }));
jest.mock('../../src/rendering/adapters/lutSkia', () => ({ createSkiaLutPipeline: jest.fn() }));
const files = jest.requireMock<{ readBundledLutBytes: jest.Mock; digestLutBytes: jest.Mock }>('../../src/platform/files/lutAssets');
const decode = jest.requireMock<{ decodeLutWithSkia: jest.Mock }>('../../src/rendering/adapters/decodeLut').decodeLutWithSkia;
const createPipeline = jest.requireMock<{ createSkiaLutPipeline: jest.Mock }>('../../src/rendering/adapters/lutSkia').createSkiaLutPipeline;
const selection = { filterId: 'identity', lookVersion: '0.1.0-draft', engineVersion: manifest.engineVersion };

beforeEach(async () => {
  const png = await readFile(join(__dirname, '../../assets/lut-drafts', manifest.engineVersion, manifest.sourceSeedSha256, manifest.assets[0]!.path));
  files.readBundledLutBytes.mockResolvedValue(png);
  files.digestLutBytes.mockImplementation(async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex'));
  decode.mockReturnValue(createLutAtlas(rgb => rgb));
});
afterEach(() => jest.resetAllMocks());

test('loads on demand, reuses validated CPU data and leaves native pipeline ownership with callers', async () => {
  const pipeline = { dispose: jest.fn() };
  createPipeline.mockReturnValue(pipeline);
  const loader = createBundledDraftLutLoader();
  expect(files.readBundledLutBytes).not.toHaveBeenCalled();
  expect(createPipeline).not.toHaveBeenCalled();
  const loaded = await loadDraftLutPipeline(loader, selection);
  expect(files.readBundledLutBytes).toHaveBeenCalledWith(1);
  expect(createPipeline).toHaveBeenCalledWith(createLutAtlas(rgb => rgb));
  expect(loaded).toMatchObject({ asset: { filterId: 'identity', status: 'draft' }, pipeline });
  await loader.load(selection);
  expect(files.readBundledLutBytes).toHaveBeenCalledTimes(1);
  loader.clearCache();
  expect(pipeline.dispose).not.toHaveBeenCalled();
  loaded.pipeline.dispose();
  expect(pipeline.dispose).toHaveBeenCalledTimes(1);
});

test('does not construct a shader from a bad checksum or stale selection', async () => {
  const loader = createBundledDraftLutLoader();
  await expect(loadDraftLutPipeline(loader, { ...selection, lookVersion: 'old' })).rejects.toThrow(/selection/);
  expect(files.readBundledLutBytes).not.toHaveBeenCalled();
  files.digestLutBytes.mockResolvedValue('0'.repeat(64));
  await expect(loadDraftLutPipeline(loader, selection)).rejects.toThrow(/checksum/);
  expect(decode).not.toHaveBeenCalled();
  expect(createPipeline).not.toHaveBeenCalled();
});

test('shader allocation failure does not discard a valid decoded LUT', async () => {
  const loader = createBundledDraftLutLoader();
  createPipeline.mockImplementationOnce(() => { throw new Error('compile'); });
  await expect(loadDraftLutPipeline(loader, selection)).rejects.toThrow('compile');
  createPipeline.mockReturnValue({ dispose: jest.fn() });
  await loadDraftLutPipeline(loader, selection);
  expect(files.readBundledLutBytes).toHaveBeenCalledTimes(1);
  expect(decode).toHaveBeenCalledTimes(1);
});

test.each(['portrait-clear', 'food-cafe', 'retro-travel'])(
  'keeps all three generations of %s distinct and clears every cache', async filterId => {
    const read = (source: typeof manifest, path: string) =>
      readFile(join(__dirname, '../../assets/lut-drafts', source.engineVersion, source.sourceSeedSha256, path));
    const current = manifest.assets.find(asset => asset.filterId === filterId)!;
    const second = secondRetained.assets.find(asset => asset.filterId === filterId)!;
    const first = firstRetained.assets.find(asset => asset.filterId === filterId)!;
    const [currentBytes, secondBytes, firstBytes] = await Promise.all([
      read(manifest, current.path), read(secondRetained, second.path), read(firstRetained, first.path)]);
    files.readBundledLutBytes.mockImplementation(async (moduleId: number) =>
      moduleId >= 201 ? secondBytes : moduleId >= 101 ? firstBytes : currentBytes);
    const loader = createBundledDraftLutLoader();
    const selections = [current, second, first].map(asset =>
      ({ filterId, lookVersion: asset.lookVersion, engineVersion: manifest.engineVersion }));
    const loadAll = async () => {
      const hashes: string[] = [];
      for (const item of selections) hashes.push((await loader.load(item)).asset.sha256);
      return hashes;
    };
    expect(await loadAll()).toEqual([current.sha256, second.sha256, first.sha256]);
    expect(new Set([current.sha256, second.sha256, first.sha256]).size).toBe(3);
    await loadAll();
    expect(files.readBundledLutBytes).toHaveBeenCalledTimes(3);
    loader.clearCache();
    await loadAll();
    expect(files.readBundledLutBytes).toHaveBeenCalledTimes(6);
  },
);

test('noir keeps its first black-and-white revision next to the opened-shadow one', async () => {
  const read = (source: typeof manifest, path: string) =>
    readFile(join(__dirname, '../../assets/lut-drafts', source.engineVersion, source.sourceSeedSha256, path));
  const current = manifest.assets.find(asset => asset.filterId === 'scene-noir')!;
  const first = monoRetained.assets.find(asset => asset.filterId === 'scene-noir')!;
  expect([current.lookVersion, first.lookVersion]).toEqual(['0.2.0-draft', '0.1.0-draft']);
  const [currentBytes, firstBytes] = await Promise.all([read(manifest, current.path), read(monoRetained, first.path)]);
  files.readBundledLutBytes.mockImplementation(async (moduleId: number) => moduleId >= 301 ? firstBytes : currentBytes);
  const loader = createBundledDraftLutLoader();
  const load = (asset: { lookVersion: string }) =>
    loader.load({ filterId: 'scene-noir', lookVersion: asset.lookVersion, engineVersion: manifest.engineVersion });
  expect((await load(current)).asset.sha256).toBe(current.sha256);
  expect((await load(first)).asset.sha256).toBe(first.sha256);
  expect(current.sha256).not.toBe(first.sha256);
});
