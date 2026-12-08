import { defineConfig } from 'astro/config';
import {loadLibraryRelease} from './src/data/library-release.mjs';
// Disabled by default; require exact record-level release approval for production routes.
const preview=process.env.AK_BUILD_TARGET!=='production';
const release=loadLibraryRelease();
export default defineConfig({
 site:'https://chambersofak.in',output:'static',trailingSlash:'never',build:{format:'file'},
 integrations:(preview||release.enabled)?[{
  name:'ak-library-preview',
  hooks:{'astro:config:setup':({injectRoute})=>{injectRoute({pattern:'/legal-library',entrypoint:'./src/previews/LegalLibrary.astro',prerender:true});injectRoute({pattern:'/library/[slug]',entrypoint:'./src/previews/LibraryInstrument.astro',prerender:true});}}
 }]:[]
});
