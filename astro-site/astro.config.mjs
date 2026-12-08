import { defineConfig } from 'astro/config';
// Preview routes must not participate in production bundling.
const preview=process.env.AK_BUILD_TARGET!=='production';
export default defineConfig({
 site:'https://chambersofak.in',output:'static',trailingSlash:'never',build:{format:'file'},
 integrations:preview?[{
  name:'ak-library-preview',
  hooks:{'astro:config:setup':({injectRoute})=>{injectRoute({pattern:'/legal-library',entrypoint:'./src/previews/LegalLibrary.astro',prerender:true});injectRoute({pattern:'/library/[slug]',entrypoint:'./src/previews/LibraryInstrument.astro',prerender:true});}}
 }]:[]
});
