import manifest from '../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/filter-manifest.json';
import type { LutManifestExpectation } from './lutManifest';

export const bundledLutManifest: unknown = manifest;
export const bundledLutExpectation: LutManifestExpectation = {
  sourceSeedSha256: 'daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15',
  lookVersions: new Map([
    ['identity', '0.1.0-draft'],
    ['light-afternoon', '0.3.0-draft'],
    ['light-milk', '0.4.0-draft'],
    ['light-spring', '0.4.0-draft'],
    ['time-summer', '0.4.0-draft'],
    ['time-diary', '0.3.0-draft'],
    ['time-night', '0.3.0-draft'],
    ['scene-dawn', '0.2.0-draft'],
    ['scene-rain', '0.3.0-draft'],
    ['scene-ending', '0.3.0-draft'],
    ['retro-film', '0.6.0-draft'],
    ['retro-digital', '0.3.0-draft'],
    ['retro-rose', '0.4.0-draft'],
    ['retro-travel', '0.5.0-draft'],
    ['portrait-clear', '0.4.0-draft'],
    ['portrait-peach', '0.3.0-draft'],
    ['food-table', '0.3.0-draft'],
    ['food-cafe', '0.4.0-draft'],
    ['scene-noir', '0.2.0-draft'],
    ['portrait-mono', '0.1.0-draft'],
  ]),
};

// Literal Metro modules; each .lut is an exact byte copy of its canonical PNG.
// Paths/checksums stay pinned to the immutable manifest. Never load arbitrary URLs.
export const bundledLutModules: Readonly<Record<string, number>> = Object.freeze({
  'luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/identity-5f6daa0568b6ae9153b1d8af6b88c716904e0eed03b7d10b71ec78c09ae32a7a.lut'),
  'luts/light-afternoon-203cda9ca91999f8c690888ac97c3cb0c33007bd665dba7b252bad1fe9cda63a.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/light-afternoon-203cda9ca91999f8c690888ac97c3cb0c33007bd665dba7b252bad1fe9cda63a.lut'),
  'luts/light-milk-6bc6915829bb1341e9e36eaefb73bbe9f64abc4bde4443e3f22b7808b17b0928.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/light-milk-6bc6915829bb1341e9e36eaefb73bbe9f64abc4bde4443e3f22b7808b17b0928.lut'),
  'luts/light-spring-182e2a2b15675a3e3eb18887ab379271fe74bbc00e8ec4b61183764df611448d.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/light-spring-182e2a2b15675a3e3eb18887ab379271fe74bbc00e8ec4b61183764df611448d.lut'),
  'luts/time-summer-17f521fea764c995219cc60dbe5f5a1584d30b029e62af75a302d9f7950a3b09.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/time-summer-17f521fea764c995219cc60dbe5f5a1584d30b029e62af75a302d9f7950a3b09.lut'),
  'luts/time-diary-fba4f196e60ec61592208a65129604ce6ac8d685ec57a4f85bd738b1bd17aaaa.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/time-diary-fba4f196e60ec61592208a65129604ce6ac8d685ec57a4f85bd738b1bd17aaaa.lut'),
  'luts/time-night-7c5720bf200009d043f5e493e3b1008096651a781b317a7654d9f0915be66cd3.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/time-night-7c5720bf200009d043f5e493e3b1008096651a781b317a7654d9f0915be66cd3.lut'),
  'luts/scene-dawn-d588e1fd6b920c13f1a6a0ccecb935e6e1bf6f6ad7612d5a8a31a0618dacba6e.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/scene-dawn-d588e1fd6b920c13f1a6a0ccecb935e6e1bf6f6ad7612d5a8a31a0618dacba6e.lut'),
  'luts/scene-rain-3240a903bb888e7dc2bfd67f782558211bc79eac65a05db6c2efdde41e7bab8b.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/scene-rain-3240a903bb888e7dc2bfd67f782558211bc79eac65a05db6c2efdde41e7bab8b.lut'),
  'luts/scene-ending-09b38536f9d087e9bd91450a22cf79ebab91414d37abff866b906b209b757914.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/scene-ending-09b38536f9d087e9bd91450a22cf79ebab91414d37abff866b906b209b757914.lut'),
  'luts/retro-film-443d25a734554282bc4300de67edd93e9665fdc7b1a107f30ad10f6cbb33d623.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/retro-film-443d25a734554282bc4300de67edd93e9665fdc7b1a107f30ad10f6cbb33d623.lut'),
  'luts/retro-digital-f4f34d739a5f44b42347d3133e6a2ceb806912cc4e0379a34d0f09f4d648bc74.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/retro-digital-f4f34d739a5f44b42347d3133e6a2ceb806912cc4e0379a34d0f09f4d648bc74.lut'),
  'luts/retro-rose-bed52f3b6f8cef94174b8ab5fb3c53c831c00180e9483b45d895a5b8f37e8a40.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/retro-rose-bed52f3b6f8cef94174b8ab5fb3c53c831c00180e9483b45d895a5b8f37e8a40.lut'),
  'luts/retro-travel-6305c2d6ee077dc2f165c9f9c3c41b6ee4a66a7d61e953f1a92f5a77a9ac806e.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/retro-travel-6305c2d6ee077dc2f165c9f9c3c41b6ee4a66a7d61e953f1a92f5a77a9ac806e.lut'),
  'luts/portrait-clear-c2bfb2b3ff337f59c4582b8166e0a4245be940c9dd80c3a45b7bedcf8993df19.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/portrait-clear-c2bfb2b3ff337f59c4582b8166e0a4245be940c9dd80c3a45b7bedcf8993df19.lut'),
  'luts/portrait-peach-2d54c81dd18fd96af7b3cbed6b3b4eda897a2190e89779182384ae861f4f1e23.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/portrait-peach-2d54c81dd18fd96af7b3cbed6b3b4eda897a2190e89779182384ae861f4f1e23.lut'),
  'luts/food-table-f6e36e9f8003559904c7f7fc09af2edfb19caf77c2fbe7d3865e320c97ec4beb.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/food-table-f6e36e9f8003559904c7f7fc09af2edfb19caf77c2fbe7d3865e320c97ec4beb.lut'),
  'luts/food-cafe-b8a243a58b301e08b55d32dc55eeb7730b1dc4cb56cc6c98df1f14952fea8410.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/food-cafe-b8a243a58b301e08b55d32dc55eeb7730b1dc4cb56cc6c98df1f14952fea8410.lut'),
  'luts/scene-noir-cfbe3662e5e1d42a5267fbab2404ed316d829eab03aac2b5200d918ce7e00fcd.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/scene-noir-cfbe3662e5e1d42a5267fbab2404ed316d829eab03aac2b5200d918ce7e00fcd.lut'),
  'luts/portrait-mono-97a7857b29a852aefbf8aae8eb16a9f67539e02ac836496af49383f0c086a9ba.png': require('../../../assets/lut-drafts/lut-authoring-0.1.0/daa752291c0162100c6db943a4bc49669ad77c5859bc5827af462ff8315fcc15/luts/portrait-mono-97a7857b29a852aefbf8aae8eb16a9f67539e02ac836496af49383f0c086a9ba.lut'),
});
