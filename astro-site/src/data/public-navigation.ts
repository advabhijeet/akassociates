// Server-side build navigation; use the same release gate as SiteFooter.
import { navigation } from './site';
import { loadLibraryRelease } from './library-release.mjs';
export const showLibraryInNavigation = process.env.AK_BUILD_TARGET === 'production' && loadLibraryRelease().enabled;
export const publicNavigation = showLibraryInNavigation
  ? navigation.flatMap(link => link[0] === 'Insights' ? [link, ['Library', '/legal-library.html']] : [link])
  : navigation;
