import { defineConfig } from 'astro/config';
import {loadCompleteProvisionRelease} from './src/data/library-provisions.mjs';
import {loadLibraryRelease} from './src/data/library-release.mjs';
// Disabled by default; require exact record-level release approval for production routes.
const preview=process.env.AK_BUILD_TARGET!=='production';
const release=loadLibraryRelease();
const provisions=loadCompleteProvisionRelease();
const provisionPreview=process.env.AK_PROVISION_PREVIEW==='1';
if(process.env.AK_MSMED_DRAFT_PREVIEW==='1'&&(!provisionPreview||process.env.AK_BUILD_TARGET!=='review'))throw Error('MSMED draft requires isolated review target');
if(provisionPreview&&process.env.AK_BUILD_TARGET!=='review')throw Error('Provision preview requires isolated review target');
export default defineConfig({
 site:'https://chambersofak.in',output:'static',trailingSlash:'never',build:{format:'file'},
 integrations:(preview||release.enabled)?[{
  name:'ak-library-preview',
  hooks:{'astro:config:setup':({injectRoute})=>{injectRoute({pattern:'/legal-library',entrypoint:'./src/previews/LegalLibrary.astro',prerender:true});injectRoute({pattern:'/library/[slug]',entrypoint:'./src/previews/LibraryInstrument.astro',prerender:true});if(provisions.enabled){injectRoute({pattern:'/library/[slug]/[provision]',entrypoint:'./src/previews/LibraryProvision.astro',prerender:true});}if(provisionPreview){injectRoute({pattern:'/annotated-reader-preview',entrypoint:'./src/previews/ProvisionReaderIndex.astro',prerender:true});injectRoute({pattern:'/annotated-reader-preview/section-[section]',entrypoint:'./src/previews/ProvisionReaderPreview.astro',prerender:true});}}}
 }]:[]
});
