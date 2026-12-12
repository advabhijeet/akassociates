import { defineConfig } from 'astro/config';
import {loadLibraryRelease} from './src/data/library-release.mjs';
// Disabled by default; require exact record-level release approval for production routes.
const preview=process.env.AK_BUILD_TARGET!=='production';
const release=loadLibraryRelease();
const provisionPreview=process.env.AK_PROVISION_PREVIEW==='1';
if(provisionPreview&&process.env.AK_BUILD_TARGET!=='review')throw Error('Provision preview requires isolated review target');
export default defineConfig({
 site:'https://chambersofak.in',output:'static',trailingSlash:'never',build:{format:'file'},
 integrations:(preview||release.enabled)?[{
  name:'ak-library-preview',
  hooks:{'astro:config:setup':({injectRoute})=>{injectRoute({pattern:'/legal-library',entrypoint:'./src/previews/LegalLibrary.astro',prerender:true});injectRoute({pattern:'/library/[slug]',entrypoint:'./src/previews/LibraryInstrument.astro',prerender:true});if(provisionPreview){injectRoute({pattern:'/annotated-reader-preview',entrypoint:'./src/previews/ProvisionReaderIndex.astro',prerender:true});injectRoute({pattern:'/annotated-reader-preview/section-[section]',entrypoint:'./src/previews/ProvisionReaderPreview.astro',prerender:true});}}}
 }]:[]
});
