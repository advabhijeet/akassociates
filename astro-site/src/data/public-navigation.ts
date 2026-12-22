import {navigation} from './site';
import {loadLibraryRelease} from './library-release.mjs';
export const showPublicLibrary=()=>process.env.AK_BUILD_TARGET==='production'&&loadLibraryRelease().enabled;
export function publicNavigation(): string[][] {
  return navigation.flatMap(link=>link[0]==='Insights'&&showPublicLibrary()?[link,['Library','/legal-library.html']]:[link]);
}
