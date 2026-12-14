import firstManifest from '../../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/filter-manifest.json';
import secondManifest from '../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/filter-manifest.json';
import thirdManifest from '../../../assets/lut-drafts/lut-authoring-0.1.0/c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6/filter-manifest.json';
import { RETAINED_CATALOGS } from '../../domain/filters/retainedLooks';
import type { LutManifestExpectation } from './lutManifest';

type Asset = { filterId: string; lookVersion: string };
export type RetainedLutCatalog = Readonly<{
  manifest: unknown; expectation: LutManifestExpectation; modules: Readonly<Record<string, number>>;
}>;

// Each catalog bundles only the superseded looks and the identity they were authored against.
function catalog<T extends { sourceSeedSha256: string; assets: readonly Asset[] }>(
  source: T, modules: Readonly<Record<string, number>>): RetainedLutCatalog {
  const looks = RETAINED_CATALOGS[source.sourceSeedSha256];
  if (!looks) throw new Error('Unregistered retained LUT catalog');
  return Object.freeze({
    manifest: { ...source,
      assets: source.assets.filter(asset => asset.filterId === 'identity' || looks[asset.filterId] === asset.lookVersion) },
    expectation: { sourceSeedSha256: source.sourceSeedSha256,
      lookVersions: new Map([['identity', '0.1.0-draft'], ...Object.entries(looks)]) },
    modules,
  });
}

export const retainedLutCatalogs: Readonly<Record<string, RetainedLutCatalog>> = Object.freeze({
  [firstManifest.sourceSeedSha256]: catalog(firstManifest, Object.freeze({
    'luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.lut'),
    'luts/retro-travel-9bcbb852797f9f58a6ab0ab3d875da946f42ea96f7f4f8223a804068a67784f9.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/luts/retro-travel-9bcbb852797f9f58a6ab0ab3d875da946f42ea96f7f4f8223a804068a67784f9.lut'),
    'luts/portrait-clear-6e7d657fc3f4ef241616e715941e8c2d016c27adf33ab85d9671c05885d9a47b.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/luts/portrait-clear-6e7d657fc3f4ef241616e715941e8c2d016c27adf33ab85d9671c05885d9a47b.lut'),
    'luts/food-cafe-2af30d4d9653e704d1b86de370d71adb382ee8364004524e43a71a72dd1f9a34.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0f1e92e3a92bcfa8945db7e8a720ad2d3a247fdc7d4af1451db17c06484e8a6/luts/food-cafe-2af30d4d9653e704d1b86de370d71adb382ee8364004524e43a71a72dd1f9a34.lut'),
  })),
  [secondManifest.sourceSeedSha256]: catalog(secondManifest, Object.freeze({
    'luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.lut'),
    'luts/light-afternoon-12ff730ffdb6a9c056bab574e534fa37d05ec6b10abc39bb70ec905a95511888.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/light-afternoon-12ff730ffdb6a9c056bab574e534fa37d05ec6b10abc39bb70ec905a95511888.lut'),
    'luts/light-milk-be1f13c137448100412619c87e701a7e6051724c8585fb42f78a1829a7859426.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/light-milk-be1f13c137448100412619c87e701a7e6051724c8585fb42f78a1829a7859426.lut'),
    'luts/light-spring-be946ab4254d2ecce82154e3c1f2a3910420846363b786ccd11e91b3dd71cfe9.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/light-spring-be946ab4254d2ecce82154e3c1f2a3910420846363b786ccd11e91b3dd71cfe9.lut'),
    'luts/time-summer-969d6c263c71c63430d6df700168e24d6d2a4b57a40e065d13547131b080dfe0.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/time-summer-969d6c263c71c63430d6df700168e24d6d2a4b57a40e065d13547131b080dfe0.lut'),
    'luts/time-diary-c6ff4b50a68bb7a41d7314954715fd3e47fdc41af05da56c346ae6fbd3c7eceb.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/time-diary-c6ff4b50a68bb7a41d7314954715fd3e47fdc41af05da56c346ae6fbd3c7eceb.lut'),
    'luts/time-night-55380bf9790a5b4b31180e6f85f1982f6405f6ff080873cf596a0c5c5fce865b.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/time-night-55380bf9790a5b4b31180e6f85f1982f6405f6ff080873cf596a0c5c5fce865b.lut'),
    'luts/scene-dawn-a5a38e22587bfcd5e2b45f4bf0ab04a492ad47cdf4c85e95a2db99fed7936490.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/scene-dawn-a5a38e22587bfcd5e2b45f4bf0ab04a492ad47cdf4c85e95a2db99fed7936490.lut'),
    'luts/scene-rain-65402c2274863d5fbe1f87f21b98428e6451b26282d2fe2112202ca902c026a2.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/scene-rain-65402c2274863d5fbe1f87f21b98428e6451b26282d2fe2112202ca902c026a2.lut'),
    'luts/scene-ending-e03df795d91b08999ef3ff75e0e3237797467b84a229c47433d890939d89a2a8.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/scene-ending-e03df795d91b08999ef3ff75e0e3237797467b84a229c47433d890939d89a2a8.lut'),
    'luts/retro-rose-9913c0c1f41b373369543464b69ec88e8fef3bcb67d016d7c48faac99a9c6ddf.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/retro-rose-9913c0c1f41b373369543464b69ec88e8fef3bcb67d016d7c48faac99a9c6ddf.lut'),
    'luts/retro-travel-ccc77f48c28fbce8da506b3fc255d8ade973e10f4778230ea5c39b0dac3ed93f.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/retro-travel-ccc77f48c28fbce8da506b3fc255d8ade973e10f4778230ea5c39b0dac3ed93f.lut'),
    'luts/portrait-clear-9abddb2f57e957a0dbee2eecd13a4f01ac38f7c515ba71ec4ec4555ceb1ba747.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/portrait-clear-9abddb2f57e957a0dbee2eecd13a4f01ac38f7c515ba71ec4ec4555ceb1ba747.lut'),
    'luts/portrait-peach-5a060248b59e369e4ebbcc79ee7566c9b4cf6920f598573ba1de8fe08d451798.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/portrait-peach-5a060248b59e369e4ebbcc79ee7566c9b4cf6920f598573ba1de8fe08d451798.lut'),
    'luts/food-table-0f266056128e288dcc5e7954995315692e3faac816ee0a345dc317c141a3d59e.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/food-table-0f266056128e288dcc5e7954995315692e3faac816ee0a345dc317c141a3d59e.lut'),
    'luts/food-cafe-e847eaa500c25733d0f36b5c38e0c58dbb1f02479c4b9ed1ebf6a4c6f5a6c226.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c8ea7f44914526b054178910ff80954d4707e9b7e0a3f00f8df7f3d2c08c6969/luts/food-cafe-e847eaa500c25733d0f36b5c38e0c58dbb1f02479c4b9ed1ebf6a4c6f5a6c226.lut'),
  })),
  [thirdManifest.sourceSeedSha256]: catalog(thirdManifest, Object.freeze({
    'luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6/luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.lut'),
    'luts/scene-noir-e353dcb10b234502bc1be4806f2bd30d128b80d8a66d17eb39e73e4da3df14be.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/c0c18fe0c135ff6ee402d8dbef1dcfe162d509764dffb2cf11e0571e20fed6f6/luts/scene-noir-e353dcb10b234502bc1be4806f2bd30d128b80d8a66d17eb39e73e4da3df14be.lut'),
  })),
});
